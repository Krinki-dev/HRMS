function shiftMinutes(value) {
  if (typeof value !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    throw new Error('INVALID_SHIFT_TIME');
  }
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}

function shiftDuration(startTime, endTime) {
  let minutes = shiftMinutes(endTime) - shiftMinutes(startTime);
  if (minutes <= 0) minutes += 24 * 60;
  return minutes / 60;
}

async function countCompanyEmployeesByField(db, companyId, field, ids) {
  if (!ids.length) return new Map();
  const rows = await db.employees.groupBy({
    by: [field],
    where: { company_id: companyId, [field]: { in: ids } },
    _count: { _all: true },
  });
  return new Map(rows.map((row) => [row[field], row._count._all]));
}

async function countCompanyActiveShiftAssignments(db, companyId, shiftIds) {
  if (!shiftIds.length) return new Map();
  const employees = await db.employees.findMany({
    where: { company_id: companyId },
    select: { id: true },
  });
  const employeeIds = employees.map((employee) => employee.id);
  if (!employeeIds.length) return new Map();
  const rows = await db.employee_shifts.groupBy({
    by: ['shift_id'],
    where: {
      shift_id: { in: shiftIds },
      employee_id: { in: employeeIds },
      effective_to: null,
      deleted_at: null,
    },
    _count: { _all: true },
  });
  return new Map(rows.map((row) => [row.shift_id, row._count._all]));
}

function validateWeekOffs(weekOffs) {
  if (!Array.isArray(weekOffs) || weekOffs.some(day => !Number.isInteger(day) || day < 0 || day > 6)) {
    throw new Error('INVALID_WEEK_OFFS');
  }
}

const settingsService = {

  getCompany: async (db, companyId) => {
    const company = await db.companies.findFirst({
      where: { id: companyId, deleted_at: null },
    });
    if (!company) throw new Error('NOT_FOUND');
    return company;
  },

  updateCompany: async (db, companyId, data) => {
    return db.companies.update({
      where: { id: companyId },
      data: {
        name:                 data.name                || undefined,
        legal_name:           data.legalName           ?? undefined,
        gstin:                data.gstin               ?? undefined,
        pan:                  data.pan                 ?? undefined,
        cin:                  data.cin                 ?? undefined,
        address:              data.address             ?? undefined,
        city:                 data.city                ?? undefined,
        state:                data.state               ?? undefined,
        pincode:              data.pincode             ?? undefined,
        phone:                data.phone               ?? undefined,
        email:                data.email               ?? undefined,
        website:              data.website             ?? undefined,
        epf_number:           data.epfNumber           ?? undefined,
        esic_number:          data.esicNumber          ?? undefined,
        pt_number:            data.ptNumber            ?? undefined,
        lwf_number:           data.lwfNumber           ?? undefined,
        financial_year_start: data.financialYearStart  ? parseInt(data.financialYearStart) : undefined,
        working_days_month:   data.workingDaysMonth    ? parseInt(data.workingDaysMonth)   : undefined,
        overtime_threshold:   data.overtimeThreshold   ? parseInt(data.overtimeThreshold)  : undefined,
        payslip_password_type: data.payslipPasswordType ?? undefined,
      },
    });
  },

  listHolidays: async (db, companyId, year) => {
    const y = parseInt(year) || new Date().getFullYear();
    return db.holidays.findMany({
      where: { company_id: companyId, year: y, deleted_at: null },
      orderBy: { date: 'asc' },
    });
  },

  addHoliday: async (db, companyId, data) => {
    const date = new Date(data.date);
    const year = date.getFullYear();

    const exists = await db.holidays.findFirst({
      where: { company_id: companyId, date, deleted_at: null },
    });
    if (exists) throw new Error('DUPLICATE_DATE');

    return db.holidays.create({
      data: {
        company_id:         companyId,
        name:               data.name,
        date,
        year,
        type:               data.type              || 'national',
        applicable_branches: JSON.stringify(data.applicableBranches || []),
        recurring_yearly:   data.recurringYearly   || false,
      },
    });
  },

  loadNationalHolidays: async (db, companyId, year) => {
    const y = parseInt(year) || new Date().getFullYear();

    const NATIONAL = [
      { name: 'New Year\'s Day',      date: `${y}-01-01`, type: 'national' },
      { name: 'Republic Day',         date: `${y}-01-26`, type: 'national' },
      { name: 'Holi',                 date: `${y}-03-14`, type: 'national' },
      { name: 'Good Friday',          date: `${y}-04-18`, type: 'national' },
      { name: 'Dr. Ambedkar Jayanti', date: `${y}-04-14`, type: 'national' },
      { name: 'Labour Day',           date: `${y}-05-01`, type: 'national' },
      { name: 'Independence Day',     date: `${y}-08-15`, type: 'national' },
      { name: 'Gandhi Jayanti',       date: `${y}-10-02`, type: 'national' },
      { name: 'Diwali',               date: `${y}-10-20`, type: 'national' },
      { name: 'Christmas Day',        date: `${y}-12-25`, type: 'national' },
    ];

    let added = 0;
    for (const h of NATIONAL) {
      const date = new Date(h.date);
      const exists = await db.holidays.findFirst({
        where: { company_id: companyId, date, deleted_at: null },
      });
      if (!exists) {
        await db.holidays.create({
          data: {
            company_id:         companyId,
            name:               h.name,
            date,
            year:               y,
            type:               h.type,
            applicable_branches: '[]',
            recurring_yearly:   true,
          },
        });
        added++;
      }
    }

    return { added, total: NATIONAL.length };
  },

  updateHoliday: async (db, companyId, id, data) => {
    const h = await db.holidays.findFirst({ where: { id, company_id: companyId, deleted_at: null } });
    if (!h) throw new Error('NOT_FOUND');
    return db.holidays.update({
      where: { id },
      data: {
        name:             data.name             || h.name,
        type:             data.type             || h.type,
        recurring_yearly: data.recurringYearly  ?? h.recurring_yearly,
      },
    });
  },

  deleteHoliday: async (db, companyId, id) => {
    const h = await db.holidays.findFirst({ where: { id, company_id: companyId } });
    if (!h) throw new Error('NOT_FOUND');
    return db.holidays.update({ where: { id }, data: { deleted_at: new Date() } });
  },

  listShifts: async (db, companyId) => {
    const shifts = await db.shifts.findMany({
      where: { company_id: companyId, deleted_at: null },
      orderBy: { name: 'asc' },
    });
    const counts = await countCompanyActiveShiftAssignments(db, companyId, shifts.map((shift) => shift.id));
    return shifts.map((shift) => ({
      ...shift,
      week_offs: JSON.parse(shift.week_offs || '[0,6]'),
      employeeCount: counts.get(shift.id) || 0,
    }));
  },

  createShift: async (db, companyId, data) => {
    if (!data.name || !data.startTime || !data.endTime) throw new Error('MISSING_FIELDS');

    const totalHours = shiftDuration(data.startTime, data.endTime);
    const weekOffs = data.weekOffs ?? [0, 6];
    validateWeekOffs(weekOffs);

    return db.shifts.create({
      data: {
        company_id:       companyId,
        name:             data.name,
        start_time:       data.startTime,
        end_time:         data.endTime,
        total_hours:      totalHours,
        late_grace_mins:  data.lateGraceMins  ?? 15,
        early_leave_mins: data.earlyLeaveMins ?? 15,
        week_offs:        JSON.stringify(weekOffs), 
        is_active:        true,
      },
    });
  },

  updateShift: async (db, companyId, id, data) => {
    const s = await db.shifts.findFirst({ where: { id, company_id: companyId, deleted_at: null } });
    if (!s) throw new Error('NOT_FOUND');

    const startTime = data.startTime ?? s.start_time;
    const endTime = data.endTime ?? s.end_time;
    const totalHours = shiftDuration(startTime, endTime);
    if (data.weekOffs !== undefined) validateWeekOffs(data.weekOffs);

    return db.shifts.update({
      where: { id },
      data: {
        name:             data.name             || s.name,
        start_time:       startTime,
        end_time:         endTime,
        total_hours:      totalHours,
        late_grace_mins:  data.lateGraceMins    ?? s.late_grace_mins,
        early_leave_mins: data.earlyLeaveMins   ?? s.early_leave_mins,
        week_offs:        data.weekOffs ? JSON.stringify(data.weekOffs) : s.week_offs,
        is_active:        data.isActive         ?? s.is_active,
      },
    });
  },

  deleteShift: async (db, companyId, id) => {
    const s = await db.shifts.findFirst({
      where: { id, company_id: companyId, deleted_at: null },
    });
    if (!s) throw new Error('NOT_FOUND');
    const counts = await countCompanyActiveShiftAssignments(db, companyId, [id]);
    if ((counts.get(id) || 0) > 0) throw new Error('SHIFT_IN_USE');
    return db.shifts.update({ where: { id }, data: { deleted_at: new Date() } });
  },

  assignShift: async (db, companyId, shiftId, { employeeIds, effectiveFrom }) => {
    const uniqueEmployeeIds = [...new Set((Array.isArray(employeeIds) ? employeeIds : []).filter(Boolean))];
    if (!uniqueEmployeeIds.length) throw new Error('EMPLOYEES_REQUIRED');

    const from = effectiveFrom ? new Date(effectiveFrom) : new Date();
    if (Number.isNaN(from.getTime())) throw new Error('INVALID_EFFECTIVE_DATE');

    return db.$transaction(async (tx) => {
      const shift = await tx.shifts.findFirst({
        where: { id: shiftId, company_id: companyId, deleted_at: null, is_active: true },
      });
      if (!shift) throw new Error('NOT_FOUND');

      const employees = await tx.employees.findMany({
        where: {
          id: { in: uniqueEmployeeIds },
          company_id: companyId,
          status: 'active',
          deleted_at: null,
        },
        select: { id: true },
      });
      if (employees.length !== uniqueEmployeeIds.length) throw new Error('NOT_FOUND');

      const activeAssignments = await tx.employee_shifts.findMany({
        where: { employee_id: { in: uniqueEmployeeIds }, effective_to: null, deleted_at: null },
        include: { shift: { select: { company_id: true } } },
      });
      if (activeAssignments.some((assignment) => assignment.shift?.company_id !== companyId)) {
        throw new Error('SHIFT_ASSIGNMENT_CONFLICT');
      }
      if (activeAssignments.some((assignment) => from <= new Date(assignment.effective_from))) {
        throw new Error('INVALID_EFFECTIVE_DATE');
      }

      for (const employee of employees) {
        await tx.employee_shifts.updateMany({
          where: { employee_id: employee.id, effective_to: null, deleted_at: null },
          data:  { effective_to: from },
        });
        await tx.employee_shifts.create({
          data: { employee_id: employee.id, shift_id: shiftId, effective_from: from },
        });
      }

      return { assigned: employees.length };
    });
  },

  listDepartments: async (db, companyId) => {
    const departments = await db.departments.findMany({
      where: { company_id: companyId, is_active: true, deleted_at: null },
      orderBy: { name: 'asc' },
    });
    const departmentIds = departments.map((department) => department.id);
    const employeeCounts = departmentIds.length
      ? await db.employees.groupBy({
          by: ['department_id'],
          where: { company_id: companyId, department_id: { in: departmentIds } },
          _count: { _all: true },
        })
      : [];
    const countByDepartment = new Map(employeeCounts.map((row) => [row.department_id, row._count._all]));
    return departments.map((department) => ({
      ...department,
      _count: { employees: countByDepartment.get(department.id) || 0 },
    }));
  },

  createDepartment: async (db, companyId, data) => {
    if (!data.name?.trim()) throw new Error('NAME_REQUIRED');
    const exists = await db.departments.findFirst({
      where: { company_id: companyId, name: data.name.trim(), deleted_at: null },
    });
    if (exists) throw new Error('DUPLICATE');
    return db.departments.create({
      data: { company_id: companyId, name: data.name.trim(), is_active: true },
    });
  },

  updateDepartment: async (db, companyId, id, data) => {
    const d = await db.departments.findFirst({ where: { id, company_id: companyId, deleted_at: null } });
    if (!d) throw new Error('NOT_FOUND');
    return db.departments.update({
      where: { id },
      data: { name: data.name || d.name, is_active: data.isActive ?? d.is_active },
    });
  },

  deleteDepartment: async (db, companyId, id) => {
    const d = await db.departments.findFirst({
      where: { id, company_id: companyId, deleted_at: null },
    });
    if (!d) throw new Error('NOT_FOUND');
    const employeeCount = await db.employees.count({ where: { department_id: id, company_id: companyId } });
    if (employeeCount > 0) throw new Error('HAS_EMPLOYEES');
    return db.departments.update({ where: { id }, data: { deleted_at: new Date(), is_active: false } });
  },

  listDesignations: async (db, companyId) => {
    const designations = await db.designations.findMany({
      where: { company_id: companyId, is_active: true, deleted_at: null },
      orderBy: [{ level: 'asc' }, { name: 'asc' }],
    });
    const counts = await countCompanyEmployeesByField(db, companyId, 'designation_id', designations.map((row) => row.id));
    return designations.map((designation) => ({
      ...designation,
      _count: { employees: counts.get(designation.id) || 0 },
    }));
  },

  createDesignation: async (db, companyId, data) => {
    if (!data.name?.trim()) throw new Error('NAME_REQUIRED');
    const exists = await db.designations.findFirst({
      where: { company_id: companyId, name: data.name.trim(), deleted_at: null },
    });
    if (exists) throw new Error('DUPLICATE');
    return db.designations.create({
      data: { company_id: companyId, name: data.name.trim(), level: data.level ? parseInt(data.level) : null, is_active: true },
    });
  },

  updateDesignation: async (db, companyId, id, data) => {
    const d = await db.designations.findFirst({ where: { id, company_id: companyId, deleted_at: null } });
    if (!d) throw new Error('NOT_FOUND');
    return db.designations.update({
      where: { id },
      data: {
        name:      data.name      || d.name,
        level:     data.level != null ? parseInt(data.level) : d.level,
        is_active: data.isActive  ?? d.is_active,
      },
    });
  },

  deleteDesignation: async (db, companyId, id) => {
    const d = await db.designations.findFirst({
      where: { id, company_id: companyId, deleted_at: null },
    });
    if (!d) throw new Error('NOT_FOUND');
    const employeeCount = await db.employees.count({ where: { designation_id: id, company_id: companyId } });
    if (employeeCount > 0) throw new Error('HAS_EMPLOYEES');
    return db.designations.update({ where: { id }, data: { deleted_at: new Date(), is_active: false } });
  },

  listBranches: async (db, companyId) => {
    const branches = await db.branches.findMany({
      where: { company_id: companyId, is_active: true, deleted_at: null },
      orderBy: { name: 'asc' },
    });
    const counts = await countCompanyEmployeesByField(db, companyId, 'branch_id', branches.map((row) => row.id));
    return branches.map((branch) => ({
      ...branch,
      _count: { employees: counts.get(branch.id) || 0 },
    }));
  },

  createBranch: async (db, companyId, data) => {
    if (!data.name?.trim()) throw new Error('NAME_REQUIRED');
    return db.branches.create({
      data: {
        company_id: companyId,
        name:       data.name.trim(),
        address:    data.address  || null,
        city:       data.city     || null,
        state:      data.state    || null,
        pincode:    data.pincode  || null,
        phone:      data.phone    || null,
        is_active:  true,
      },
    });
  },

  updateBranch: async (db, companyId, id, data) => {
    const b = await db.branches.findFirst({ where: { id, company_id: companyId, deleted_at: null } });
    if (!b) throw new Error('NOT_FOUND');
    return db.branches.update({
      where: { id },
      data: {
        name:      data.name      || b.name,
        address:   data.address   ?? b.address,
        city:      data.city      ?? b.city,
        state:     data.state     ?? b.state,
        pincode:   data.pincode   ?? b.pincode,
        phone:     data.phone     ?? b.phone,
        is_active: data.isActive  ?? b.is_active,
      },
    });
  },

  deleteBranch: async (db, companyId, id) => {
    const b = await db.branches.findFirst({
      where: { id, company_id: companyId, deleted_at: null },
    });
    if (!b) throw new Error('NOT_FOUND');
    const employeeCount = await db.employees.count({ where: { branch_id: id, company_id: companyId } });
    if (employeeCount > 0) throw new Error('HAS_EMPLOYEES');
    return db.branches.update({ where: { id }, data: { deleted_at: new Date(), is_active: false } });
  },
};

module.exports = settingsService;

