'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const DATABASE_URL = process.env.OPERATIONAL_RESTRICTED_TEST_DATABASE_URL;

test('Employee nested bank and document operations cannot cross company boundaries in PostgreSQL', {
  skip: !DATABASE_URL && 'OPERATIONAL_RESTRICTED_TEST_DATABASE_URL is not configured',
}, async (t) => {
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });
  const employees = require('../modules/employees/employees.service');
  const extended = require('../modules/employees/employees.extended.service');
  const { lifecycleService } = require('../modules/employees/employees.lifecycle.service');
  t.after(() => db.$disconnect());

  const companyA = await db.companies.create({ data: { name: 'Employee Nested Isolation A' } });
  const companyB = await db.companies.create({ data: { name: 'Employee Nested Isolation B' } });
  const employeeA = await db.employees.create({
    data: { company_id: companyA.id, employee_code: 'NEST-A-001', first_name: 'Asha', last_name: 'Rao', status: 'active' },
  });
  const employeeB = await db.employees.create({
    data: { company_id: companyB.id, employee_code: 'NEST-B-001', first_name: 'Bilal', last_name: 'Khan', status: 'active' },
  });
  const employeeA2 = await db.employees.create({
    data: { company_id: companyA.id, employee_code: 'NEST-A-002', first_name: 'Amit', last_name: 'Rao', status: 'active' },
  });
  const branchA = await db.branches.create({ data: { company_id: companyA.id, name: 'Company A Branch' } });
  const branchB = await db.branches.create({ data: { company_id: companyB.id, name: 'Company B Branch' } });
  const departmentA = await db.departments.create({ data: { company_id: companyA.id, name: 'Company A Department' } });
  const departmentB = await db.departments.create({ data: { company_id: companyB.id, name: 'Company B Department' } });
  const designationA = await db.designations.create({ data: { company_id: companyA.id, name: 'Company A Designation' } });
  const designationB = await db.designations.create({ data: { company_id: companyB.id, name: 'Company B Designation' } });
  const importedEmployeeIds = [];
  const roleA = await db.roles.create({ data: { company_id: companyA.id, name: 'Company A HR', permissions: '{}' } });
  const roleB = await db.roles.create({ data: { company_id: companyB.id, name: 'Company B HR', permissions: '{}' } });
  const creatorA = await db.users.create({
    data: { company_id: companyA.id, role_id: roleA.id, name: 'Company A Creator', email: `creator-a-${Date.now()}@example.test`, password_hash: 'test-hash' },
  });
  const salaryStructureA = await db.salary_structures.create({
    data: { company_id: companyA.id, name: 'Company A Structure', components: '[]' },
  });
  const salaryStructureB = await db.salary_structures.create({
    data: { company_id: companyB.id, name: 'Company B Structure', components: '[]' },
  });
  await assert.rejects(
    () => db.employee_salaries.create({
      data: {
        company_id: companyA.id,
        employee_id: employeeA.id,
        salary_structure_id: salaryStructureB.id,
        ctc_annual: 900000, basic: 30000, hra: 10000, gross_monthly: 40000,
        net_monthly: 38000, effective_from: new Date('2026-01-01T00:00:00.000Z'),
      },
    }),
    (error) => error.code === 'P2003',
  );
  const currentSalaryA = await db.employee_salaries.create({
    data: {
      company_id: companyA.id,
      employee_id: employeeA.id,
      salary_structure_id: salaryStructureA.id,
      ctc_annual: 900000, basic: 30000, hra: 10000, gross_monthly: 40000,
      net_monthly: 38000, effective_from: new Date('2026-01-01T00:00:00.000Z'),
    },
  });
  const onboardingDraftA = await extended.draftService.createDraft(db, companyA.id, creatorA.id);
  const foreignLogin = await db.users.create({
    data: {
      company_id: companyB.id, employee_id: employeeA.id, role_id: roleB.id,
      name: 'Company B Login', email: 'foreign-login@example.test', password_hash: 'test-hash',
    },
  });
  await db.employees.update({
    where: { id: employeeA.id },
    data: {
      branch_id: branchB.id,
      department_id: departmentB.id,
      designation_id: designationB.id,
      reporting_to: employeeB.id,
    },
  });

  const bankB = await employees.addBankAccount(db, companyB.id, employeeB.id, {
    bankName: 'Example Bank',
    accountNumber: '123456789012',
    ifscCode: 'HDFC0123456',
    isPrimary: true,
  });
  const documentB = await employees.addDocument(db, companyB.id, employeeB.id, {
    documentType: 'identity',
    documentName: 'Passport',
    documentNumber: 'P-TEST-001',
    fileName: 'passport.pdf',
    fileUrl: `${companyB.id}/employee-documents/passport.pdf`,
  });
  const addressB = await extended.addressService.upsert(db, companyB.id, employeeB.id, 'local', {
    houseNo: '2B',
    street: 'Company B Road',
    villageCity: 'Delhi',
    state: 'Delhi',
  });
  const educationB = await extended.educationService.create(db, companyB.id, employeeB.id, {
    eduLevel: 'degree',
    institutionName: 'Company B University',
  });
  const familyB = await extended.familyService.create(db, companyB.id, employeeB.id, {
    name: 'Company B Family Member',
    relationship: 'spouse',
  });
  const previousEmploymentB = await extended.prevEmploymentService.create(db, companyB.id, employeeB.id, {
    organizationName: 'Company B Previous Employer',
  });

  t.after(async () => {
    await db.users.deleteMany({ where: { id: foreignLogin.id } });
    await db.employee_onboarding_draft.deleteMany({ where: { id: onboardingDraftA.draftId } });
    await db.employee_salaries.deleteMany({ where: { employee_id: employeeA.id } });
    await db.employee_transfers.deleteMany({ where: { employee_id: employeeA.id } });
    await db.salary_structures.deleteMany({ where: { id: { in: [salaryStructureA.id, salaryStructureB.id] } } });
    await db.employees.update({
      where: { id: employeeA.id },
      data: { branch_id: null, department_id: null, designation_id: null, reporting_to: null },
    });
    await db.employee_bank_accounts.deleteMany({ where: { employee_id: { in: [employeeA.id, employeeB.id] } } });
    await db.employee_documents.deleteMany({ where: { employee_id: { in: [employeeA.id, employeeB.id] } } });
    await db.employee_addresses.deleteMany({ where: { employee_id: { in: [employeeA.id, employeeB.id] } } });
    await db.employee_education.deleteMany({ where: { employee_id: { in: [employeeA.id, employeeB.id] } } });
    await db.employee_family.deleteMany({ where: { employee_id: { in: [employeeA.id, employeeB.id] } } });
    await db.employee_prev_employment.deleteMany({ where: { employee_id: { in: [employeeA.id, employeeB.id] } } });
    await db.employees.deleteMany({ where: { id: { in: [employeeA.id, employeeA2.id, employeeB.id, ...importedEmployeeIds] } } });
    await db.departments.deleteMany({ where: { id: { in: [departmentA.id, departmentB.id] } } });
    await db.designations.deleteMany({ where: { id: { in: [designationA.id, designationB.id] } } });
    await db.branches.deleteMany({ where: { id: { in: [branchA.id, branchB.id] } } });
    await db.roles.deleteMany({ where: { id: roleB.id } });
    await db.companies.deleteMany({ where: { id: { in: [companyA.id, companyB.id] } } });
  });

  await t.test('Company A employee reads suppress corrupted Company B parent and login references', async () => {
    const detail = await employees.getOne(db, companyA.id, employeeA.id);
    assert.equal(detail.department, null);
    assert.equal(detail.designation, null);
    assert.equal(detail.branch, null);
    assert.equal(detail.manager, null);
    assert.equal(detail.loginAccount, null);

    const listed = await employees.list(db, companyA.id, { limit: 20 });
    const listRow = listed.data.find((row) => row.id === employeeA.id);
    assert.ok(listRow);
    assert.equal(listRow.department, null);
    assert.equal(listRow.designation, null);
    assert.equal(listRow.branch, null);

    const exported = await employees.exportList(db, companyA.id);
    const exportRow = exported.find((row) => row.id === employeeA.id);
    assert.ok(exportRow);
    assert.equal(exportRow.department, null);
    assert.equal(exportRow.designation, null);
    assert.equal(exportRow.branch, null);
    assert.equal(exportRow.manager, null);
  });

  await t.test('Employee create/update reject foreign organization references and accept same-company references', async () => {
    await db.employees.update({
      where: { id: employeeA.id },
      data: { branch_id: null, department_id: null, designation_id: null, reporting_to: null },
    });

    const foreignReferences = [
      { departmentId: departmentB.id, label: 'department' },
      { designationId: designationB.id, label: 'designation' },
      { branchId: branchB.id, label: 'branch' },
      { reportingTo: employeeB.id, label: 'reporting manager' },
    ];
    for (const { label, ...reference } of foreignReferences) {
      await assert.rejects(
        () => employees.create(db, companyA.id, {
          firstName: 'Foreign',
          lastName: 'Reference',
          employeeCode: `ORGREF-${label.toUpperCase().replace(/\s+/g, '-')}`,
          ...reference,
        }),
        { message: 'INVALID_REFERENCE' },
      );
      await assert.rejects(
        () => employees.update(db, companyA.id, employeeA.id, reference),
        { message: 'INVALID_REFERENCE' },
      );
    }

    await assert.rejects(
      () => employees.update(db, companyA.id, employeeA.id, { reportingTo: employeeA.id }),
      { message: 'INVALID_REFERENCE' },
    );

    const unchanged = await db.employees.findUnique({
      where: { id: employeeA.id },
      select: { department_id: true, designation_id: true, branch_id: true, reporting_to: true },
    });
    assert.deepEqual(unchanged, {
      department_id: null,
      designation_id: null,
      branch_id: null,
      reporting_to: null,
    });

    const updated = await employees.update(db, companyA.id, employeeA.id, {
      departmentId: departmentA.id,
      designationId: designationA.id,
      branchId: branchA.id,
      reportingTo: employeeA2.id,
    });
    assert.equal(updated.department.id, departmentA.id);
    assert.equal(updated.designation.id, designationA.id);
    assert.equal(updated.branch.id, branchA.id);
    assert.equal(updated.manager.id, employeeA2.id);
  });

  await t.test('employee workbook import/export is company-bound', async () => {
    const exportedBefore = await employees.exportList(db, companyA.id);
    assert.ok(exportedBefore.some((employee) => employee.id === employeeA.id));
    assert.ok(!exportedBefore.some((employee) => employee.id === employeeB.id));

    const beforeCount = await db.employees.count({ where: { company_id: companyA.id } });
    const foreignImport = await employees.bulkImport(db, companyA.id, [{
      employeeCode: 'NEST-IMPORT-FOREIGN',
      firstName: 'Foreign',
      lastName: 'Department',
      departmentName: 'Company B Department',
    }]);
    assert.equal(foreignImport.success, 0);
    assert.equal(foreignImport.failed, 1);
    assert.match(foreignImport.errors[0].error, /Unknown department/);
    assert.equal(await db.employees.count({ where: { company_id: companyA.id } }), beforeCount);

    const validImport = await employees.bulkImport(db, companyA.id, [{
      employeeCode: 'NEST-IMPORT-A',
      firstName: 'Imported',
      lastName: 'CompanyA',
      departmentName: 'Company A Department',
      designationName: 'Company A Designation',
      branchName: 'Company A Branch',
    }]);
    assert.equal(validImport.success, 1);
    assert.equal(validImport.failed, 0);
    const imported = await db.employees.findFirst({
      where: { company_id: companyA.id, employee_code: 'NEST-IMPORT-A', deleted_at: null },
    });
    assert.ok(imported);
    importedEmployeeIds.push(imported.id);
    assert.equal(imported.department_id, departmentA.id);
    assert.equal(imported.designation_id, designationA.id);
    assert.equal(imported.branch_id, branchA.id);

    const exportedAfter = await employees.exportList(db, companyA.id);
    assert.ok(exportedAfter.some((employee) => employee.id === imported.id));
    assert.ok(!exportedAfter.some((employee) => employee.id === employeeB.id));
  });

  await t.test('onboarding draft employee links must belong to the draft company', async () => {
    await db.employee_onboarding_draft.update({
      where: { id: onboardingDraftA.draftId },
      data: { employee_id: employeeB.id },
    });

    const corruptedDetail = await extended.draftService.getDraft(db, companyA.id, onboardingDraftA.draftId);
    assert.equal(corruptedDetail, null);
    const corruptedList = await extended.draftService.listDrafts(db, companyA.id);
    assert.equal(corruptedList.some((row) => row.draftId === onboardingDraftA.draftId), false);
    await assert.rejects(
      () => extended.draftService.completeDraft(db, companyA.id, onboardingDraftA.draftId),
      { message: 'NOT_FOUND' },
    );

    await db.employee_onboarding_draft.update({
      where: { id: onboardingDraftA.draftId },
      data: { employee_id: null },
    });
    await assert.rejects(
      () => extended.draftService.saveStep(
        db, companyA.id, onboardingDraftA.draftId, 1, { personal: { firstName: 'Foreign' } }, employeeB.id,
      ),
      { message: 'NOT_FOUND' },
    );
    const afterForeignLink = await db.employee_onboarding_draft.findUnique({
      where: { id: onboardingDraftA.draftId },
      select: { employee_id: true },
    });
    assert.equal(afterForeignLink.employee_id, null);

    await extended.draftService.saveStep(
      db, companyA.id, onboardingDraftA.draftId, 1, { personal: { firstName: 'Asha' } }, employeeA.id,
    );
    const afterOwnedLink = await db.employee_onboarding_draft.findUnique({
      where: { id: onboardingDraftA.draftId },
      select: { employee_id: true },
    });
    assert.equal(afterOwnedLink.employee_id, employeeA.id);
  });

  await t.test('same-company promotion closes and creates salary rows with company ownership', async () => {
    await db.employees.update({
      where: { id: employeeA.id },
      data: { branch_id: null, department_id: null, designation_id: null, reporting_to: null },
    });
    const promoted = await lifecycleService.transferEmployee(db, companyA.id, employeeA.id, {
      type: 'promotion',
      effectiveDate: '2026-12-01',
      salaryRevision: {
        salaryStructureId: salaryStructureA.id,
        ctcAnnual: 1000000,
        basic: 35000,
        grossMonthly: 45000,
        netMonthly: 42000,
      },
    });
    assert.equal(promoted.salaryRevision.company_id, companyA.id);
    assert.equal(promoted.salaryRevision.employee_id, employeeA.id);
    assert.equal(promoted.salaryRevision.salary_structure_id, salaryStructureA.id);
    const [salary, transferCount] = await Promise.all([
      db.employee_salaries.findUnique({ where: { id: currentSalaryA.id }, select: { effective_to: true } }),
      db.employee_transfers.count({ where: { employee_id: employeeA.id } }),
    ]);
    assert.equal(new Date(salary.effective_to).toISOString().slice(0, 10), '2026-12-01');
    assert.equal(transferCount, 1);
  });

  await t.test('Company A cannot create, update or delete bank data for Company B employee', async () => {
    await assert.rejects(
      () => employees.addBankAccount(db, companyA.id, employeeB.id, {
        bankName: 'Unauthorized Bank',
        accountNumber: '999999999999',
        ifscCode: 'ICIC0123456',
      }),
      { message: 'NOT_FOUND' },
    );
    await assert.rejects(
      () => employees.updateBankAccount(db, companyA.id, employeeB.id, bankB.id, { bankName: 'Changed by A' }),
      { message: 'NOT_FOUND' },
    );
    await assert.rejects(
      () => employees.deleteBankAccount(db, companyA.id, employeeB.id, bankB.id),
      { message: 'NOT_FOUND' },
    );

    const unchanged = await db.employee_bank_accounts.findUnique({
      where: { id: bankB.id },
      select: { bank_name: true, deleted_at: true },
    });
    assert.equal(unchanged.bank_name, 'Example Bank');
    assert.equal(unchanged.deleted_at, null);
  });

  await t.test('Company A cannot create, read or delete documents for Company B employee', async () => {
    await assert.rejects(
      () => employees.addDocument(db, companyA.id, employeeB.id, {
        documentType: 'identity',
        documentName: 'Unauthorized',
      }),
      { message: 'NOT_FOUND' },
    );
    await assert.rejects(
      () => employees.getDocumentFile(db, companyA.id, employeeB.id, documentB.id),
      { message: 'NOT_FOUND' },
    );
    await assert.rejects(
      () => employees.deleteDocument(db, companyA.id, employeeB.id, documentB.id),
      { message: 'NOT_FOUND' },
    );

    const unchanged = await db.employee_documents.findUnique({
      where: { id: documentB.id },
      select: { document_name: true, deleted_at: true },
    });
    assert.equal(unchanged.document_name, 'Passport');
    assert.equal(unchanged.deleted_at, null);
  });

  await t.test('Company A cannot read, create, update, delete or bulk-replace Company B nested employee records', async () => {
    const operations = [
      () => extended.addressService.getAll(db, companyA.id, employeeB.id),
      () => extended.addressService.upsert(db, companyA.id, employeeB.id, 'local', { houseNo: 'Unauthorized' }),
      () => extended.addressService.copyLocalToPermanent(db, companyA.id, employeeB.id),

      () => extended.educationService.list(db, companyA.id, employeeB.id),
      () => extended.educationService.create(db, companyA.id, employeeB.id, { eduLevel: 'degree' }),
      () => extended.educationService.update(db, companyA.id, employeeB.id, educationB.id, {}),
      () => extended.educationService.remove(db, companyA.id, employeeB.id, educationB.id),
      () => extended.educationService.bulkReplace(db, companyA.id, employeeB.id, []),

      () => extended.familyService.list(db, companyA.id, employeeB.id),
      () => extended.familyService.create(db, companyA.id, employeeB.id, { name: 'Unauthorized', relationship: 'child' }),
      () => extended.familyService.update(db, companyA.id, employeeB.id, familyB.id, {}),
      () => extended.familyService.remove(db, companyA.id, employeeB.id, familyB.id),
      () => extended.familyService.validateNomineeTotal(db, companyA.id, employeeB.id),
      () => extended.familyService.bulkReplace(db, companyA.id, employeeB.id, []),

      () => extended.prevEmploymentService.list(db, companyA.id, employeeB.id),
      () => extended.prevEmploymentService.create(db, companyA.id, employeeB.id, {}),
      () => extended.prevEmploymentService.update(db, companyA.id, employeeB.id, previousEmploymentB.id, {}),
      () => extended.prevEmploymentService.remove(db, companyA.id, employeeB.id, previousEmploymentB.id),
      () => extended.prevEmploymentService.bulkReplace(db, companyA.id, employeeB.id, []),
    ];
    for (const operation of operations) await assert.rejects(operation, { message: 'NOT_FOUND' });

    const [address, education, family, previous] = await Promise.all([
      db.employee_addresses.findUnique({ where: { id: addressB.id }, select: { house_no: true, deleted_at: true } }),
      db.employee_education.findUnique({ where: { id: educationB.id }, select: { edu_level: true, deleted_at: true } }),
      db.employee_family.findUnique({ where: { id: familyB.id }, select: { name: true, deleted_at: true } }),
      db.employee_prev_employment.findUnique({ where: { id: previousEmploymentB.id }, select: { organization_name: true, deleted_at: true } }),
    ]);
    assert.equal(address.house_no, '2B');
    assert.equal(education.edu_level, 'degree');
    assert.equal(family.name, 'Company B Family Member');
    assert.equal(previous.organization_name, 'Company B Previous Employer');
    for (const row of [address, education, family, previous]) assert.equal(row.deleted_at, null);
  });

  await t.test('nested child IDs cannot be substituted across employees and same-company writes still work', async () => {
    await assert.rejects(
      () => extended.educationService.update(db, companyA.id, employeeA.id, educationB.id, { eduLevel: 'changed' }),
      { message: 'NOT_FOUND' },
    );
    await assert.rejects(
      () => extended.educationService.remove(db, companyA.id, employeeA.id, educationB.id),
      { message: 'NOT_FOUND' },
    );
    await assert.rejects(
      () => extended.familyService.update(db, companyA.id, employeeA.id, familyB.id, { name: 'Changed by A' }),
      { message: 'NOT_FOUND' },
    );
    await assert.rejects(
      () => extended.familyService.remove(db, companyA.id, employeeA.id, familyB.id),
      { message: 'NOT_FOUND' },
    );
    await assert.rejects(
      () => extended.prevEmploymentService.update(db, companyA.id, employeeA.id, previousEmploymentB.id, { organizationName: 'Changed by A' }),
      { message: 'NOT_FOUND' },
    );
    await assert.rejects(
      () => extended.prevEmploymentService.remove(db, companyA.id, employeeA.id, previousEmploymentB.id),
      { message: 'NOT_FOUND' },
    );

    const educationA = await extended.educationService.create(db, companyA.id, employeeA.id, {
      eduLevel: 'degree',
      institutionName: 'Company A University',
    });
    const familyA = await extended.familyService.create(db, companyA.id, employeeA.id, {
      name: 'Company A Family Member',
      relationship: 'child',
    });
    const previousA = await extended.prevEmploymentService.create(db, companyA.id, employeeA.id, {
      organizationName: 'Company A Previous Employer',
    });

    await extended.educationService.update(db, companyA.id, employeeA.id, educationA.id, { eduLevel: 'masters' });
    await extended.familyService.update(db, companyA.id, employeeA.id, familyA.id, { name: 'Company A Updated' });
    await extended.prevEmploymentService.update(db, companyA.id, employeeA.id, previousA.id, { organizationName: 'Company A Updated Employer' });
    await extended.educationService.remove(db, companyA.id, employeeA.id, educationA.id);
    await extended.familyService.remove(db, companyA.id, employeeA.id, familyA.id);
    await extended.prevEmploymentService.remove(db, companyA.id, employeeA.id, previousA.id);

    const [foreignEducation, foreignFamily, foreignPrevious] = await Promise.all([
      db.employee_education.findUnique({ where: { id: educationB.id }, select: { edu_level: true, deleted_at: true } }),
      db.employee_family.findUnique({ where: { id: familyB.id }, select: { name: true, deleted_at: true } }),
      db.employee_prev_employment.findUnique({ where: { id: previousEmploymentB.id }, select: { organization_name: true, deleted_at: true } }),
    ]);
    assert.equal(foreignEducation.edu_level, 'degree');
    assert.equal(foreignFamily.name, 'Company B Family Member');
    assert.equal(foreignPrevious.organization_name, 'Company B Previous Employer');
    for (const row of [foreignEducation, foreignFamily, foreignPrevious]) assert.equal(row.deleted_at, null);
  });

  await t.test('bank and document child IDs cannot be substituted across employees', async () => {
    await assert.rejects(
      () => employees.updateBankAccount(db, companyA.id, employeeA.id, bankB.id, { bankName: 'Changed by A' }),
      { message: 'NOT_FOUND' },
    );
    await assert.rejects(
      () => employees.deleteBankAccount(db, companyA.id, employeeA.id, bankB.id),
      { message: 'NOT_FOUND' },
    );
    await assert.rejects(
      () => employees.getDocumentFile(db, companyA.id, employeeA.id, documentB.id),
      { message: 'NOT_FOUND' },
    );
    await assert.rejects(
      () => employees.verifyDocument(db, companyA.id, employeeA.id, documentB.id, null),
      { message: 'NOT_FOUND' },
    );
    await assert.rejects(
      () => employees.deleteDocument(db, companyA.id, employeeA.id, documentB.id),
      { message: 'NOT_FOUND' },
    );

    const [foreignBank, foreignDocument] = await Promise.all([
      db.employee_bank_accounts.findUnique({ where: { id: bankB.id }, select: { bank_name: true, deleted_at: true } }),
      db.employee_documents.findUnique({ where: { id: documentB.id }, select: { document_name: true, deleted_at: true } }),
    ]);
    assert.equal(foreignBank.bank_name, 'Example Bank');
    assert.equal(foreignBank.deleted_at, null);
    assert.equal(foreignDocument.document_name, 'Passport');
    assert.equal(foreignDocument.deleted_at, null);

    const bankA = await employees.addBankAccount(db, companyA.id, employeeA.id, {
      bankName: 'Company A Bank',
      accountNumber: '111122223333',
      ifscCode: 'SBIN0123456',
    });
    await employees.updateBankAccount(db, companyA.id, employeeA.id, bankA.id, { bankName: 'Company A Updated Bank' });
    const updatedBank = await db.employee_bank_accounts.findFirst({
      where: { id: bankA.id, employee_id: employeeA.id, deleted_at: null },
      select: { bank_name: true },
    });
    assert.equal(updatedBank.bank_name, 'Company A Updated Bank');

    const documentA = await employees.addDocument(db, companyA.id, employeeA.id, {
      documentType: 'identity',
      documentName: 'Company A ID',
    });
    assert.ok((await employees.getDocuments(db, companyA.id, employeeA.id, { userId: 'test-actor' })).some(row => row.id === documentA.id));
    assert.equal((await employees.getDocumentFile(db, companyA.id, employeeA.id, documentA.id, { userId: 'test-actor' })).id, documentA.id);
    await employees.deleteDocument(db, companyA.id, employeeA.id, documentA.id);
  });

  await t.test('Company A can create bank data for its own employee', async () => {
    const bankA = await employees.addBankAccount(db, companyA.id, employeeA.id, {
      bankName: 'Company A Bank',
      accountNumber: '111122223333',
      ifscCode: 'SBIN0123456',
      isPrimary: true,
    });
    assert.equal(bankA.employee_id, employeeA.id);
    assert.equal(bankA.bank_name, 'Company A Bank');
  });
});
