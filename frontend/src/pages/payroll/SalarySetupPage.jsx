import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'react-hot-toast';
import api from '../../services/api';
import { PageHeader, Button, Input, Select, Modal, Spinner, Tabs, Alert, ConfirmModal } from '../../components/ui/Common';

const salaryApi = {
  listStructures: () => api.get('/payroll/salary-structures').then(r => r.data),
  createStructure: (data) => api.post('/payroll/salary-structures', data).then(r => r.data),
  updateStructure: (id, data) => api.put(`/payroll/salary-structures/${id}`, data).then(r => r.data),
  deleteStructure: (id) => api.delete(`/payroll/salary-structures/${id}`).then(r => r.data),
  getEmployeeSalary: (id) => api.get(`/payroll/employee-salaries/${id}`).then(r => r.data),
  setEmployeeSalary: (data) => api.post('/payroll/employee-salaries', data).then(r => r.data),
  listEmployees: (params) => api.get('/employees', { params }).then(r => r.data),
};

const toPaise = (rupees) => Math.round(Number(rupees || 0) * 100);
const formatINR = (paise) => new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', maximumFractionDigits: 0,
}).format((Number(paise) || 0) / 100);

const TABS = [
  { id: 'structures', label: 'Salary Structures', icon: '🏗' },
  { id: 'assign', label: 'Assign Salary', icon: '👤' },
];

export default function SalarySetupPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState('structures');
  const [structureModal, setStructureModal] = useState(null);
  const [structureName, setStructureName] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [assignEmp, setAssignEmp] = useState('');
  const [ctcAnnual, setCtcAnnual] = useState('');
  const [structId, setStructId] = useState('');
  const [effectiveFrom, setEffectiveFrom] = useState(new Date().toISOString().slice(0, 10));

  const { data: structuresRes, isLoading: structuresLoading } = useQuery({
    queryKey: ['salary-structures'],
    queryFn: salaryApi.listStructures,
  });
  const { data: employeesRes } = useQuery({
    queryKey: ['employees-salary'],
    queryFn: () => salaryApi.listEmployees({ limit: 200, status: 'active' }),
  });
  const { data: salaryRes, isLoading: salaryLoading } = useQuery({
    queryKey: ['employee-salary', assignEmp],
    queryFn: () => salaryApi.getEmployeeSalary(assignEmp),
    enabled: Boolean(assignEmp),
  });

  const structures = structuresRes?.data || [];
  const employees = employeesRes?.data || [];
  const currentSalary = salaryRes?.data?.current || null;

  const saveStructure = useMutation({
    mutationFn: (data) => structureModal?.id
      ? salaryApi.updateStructure(structureModal.id, data)
      : salaryApi.createStructure(data),
    onSuccess: () => {
      toast.success(structureModal?.id ? 'Salary structure updated' : 'Salary structure created');
      qc.invalidateQueries({ queryKey: ['salary-structures'] });
      setStructureModal(null);
      setStructureName('');
    },
    onError: (error) => toast.error(error.response?.data?.message || 'Could not save salary structure'),
  });

  const removeStructure = useMutation({
    mutationFn: salaryApi.deleteStructure,
    onSuccess: () => {
      toast.success('Salary structure deleted');
      qc.invalidateQueries({ queryKey: ['salary-structures'] });
      setDeleteTarget(null);
    },
    onError: (error) => toast.error(error.response?.data?.message || 'Could not delete salary structure'),
  });

  const assignSalary = useMutation({
    mutationFn: salaryApi.setEmployeeSalary,
    onSuccess: () => {
      toast.success('Salary assigned successfully');
      qc.invalidateQueries({ queryKey: ['employee-salary', assignEmp] });
    },
    onError: (error) => toast.error(error.response?.data?.message || 'Could not assign salary'),
  });

  const openNewStructure = () => {
    setStructureName('');
    setStructureModal({ mode: 'create' });
  };
  const openEditStructure = (structure) => {
    setStructureName(structure.name || '');
    setStructureModal({ id: structure.id, mode: 'edit' });
  };
  const saveStructureForm = () => {
    if (!structureName.trim()) {
      toast.error('Enter a salary structure name');
      return;
    }
    saveStructure.mutate({ name: structureName.trim(), components: structureModal?.id ? undefined : [] });
  };
  const submitSalary = () => {
    if (!assignEmp || !structId || !ctcAnnual || Number(ctcAnnual) <= 0) {
      toast.error('Select an employee, salary structure and valid annual CTC');
      return;
    }
    assignSalary.mutate({
      employeeId: assignEmp,
      salaryStructureId: structId,
      ctcAnnual: toPaise(ctcAnnual),
      effectiveFrom,
    });
  };

  return (
    <div>
      <PageHeader title="Salary Setup" subtitle="Manage salary structures and assign employee compensation" />
      <div className="bg-white rounded-xl border border-gray-200 p-6">
        <Tabs tabs={TABS} active={tab} onChange={setTab} />

        {tab === 'structures' && (
          <div className="space-y-4">
            <div className="flex justify-between items-center gap-3">
              <div>
                <h3 className="font-semibold text-gray-900">Company salary structures</h3>
                <p className="text-sm text-gray-500">Create reusable salary plan names for employee assignments.</p>
              </div>
              <Button onClick={openNewStructure}>+ New Structure</Button>
            </div>
            {structuresLoading ? (
              <div className="flex justify-center py-8"><Spinner /></div>
            ) : structures.length === 0 ? (
              <div className="text-center py-10 border border-dashed rounded-lg">
                <p className="text-gray-600 font-medium">No salary structures created</p>
                <p className="text-sm text-gray-400 mt-1">Create a structure before assigning employee salary.</p>
              </div>
            ) : (
              <div className="space-y-2">
                {structures.map((structure) => (
                  <div key={structure.id} className="border border-gray-200 rounded-lg p-4 flex items-center justify-between gap-3">
                    <div>
                      <p className="font-semibold text-gray-900">{structure.name}</p>
                      <p className="text-xs text-gray-500 mt-1">Standard salary breakup · standard salary breakup profile</p>
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" variant="outline" onClick={() => openEditStructure(structure)}>Edit</Button>
                      <Button size="sm" variant="danger" onClick={() => setDeleteTarget(structure)}>Delete</Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'assign' && (
          <div className="space-y-5">
            <Alert type="info">
              Annual CTC is entered in rupees and stored in paise. The current default breakup calculates Basic at 40% and HRA at 20% of monthly CTC, with the balance as Special Allowance. PF and ESI use the configured default statutory rates; Professional Tax and TDS default to zero until configured.
            </Alert>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Select
                label="Employee"
                required
                options={employees.map((employee) => ({ value: employee.id, label: `${employee.fullName} (${employee.employeeCode})` }))}
                placeholder="Select employee"
                value={assignEmp}
                onChange={(event) => setAssignEmp(event.target.value)}
              />
              <Select
                label="Salary Structure"
                required
                options={structures.map((structure) => ({ value: structure.id, label: structure.name }))}
                placeholder="Select salary structure"
                value={structId}
                onChange={(event) => setStructId(event.target.value)}
              />
              <Input
                label="Annual CTC (₹)"
                type="number"
                required
                min="1"
                placeholder="e.g. 360000"
                value={ctcAnnual}
                onChange={(event) => setCtcAnnual(event.target.value)}
              />
              <div>
                <label className="text-xs font-medium text-gray-600 mb-1 block">Effective From</label>
                <input
                  type="date"
                  value={effectiveFrom}
                  onChange={(event) => setEffectiveFrom(event.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm"
                />
              </div>
            </div>

            {salaryLoading && <div className="flex justify-center py-4"><Spinner /></div>}
            {currentSalary && (
              <div className="rounded-lg border border-blue-200 bg-blue-50 p-4">
                <h3 className="font-semibold text-blue-900 mb-3">Current salary</h3>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                  <div><p className="text-xs text-blue-600">Annual CTC</p><p className="font-semibold">{formatINR(currentSalary.ctc_annual)}</p></div>
                  <div><p className="text-xs text-blue-600">Gross monthly</p><p className="font-semibold">{formatINR(currentSalary.gross_monthly)}</p></div>
                  <div><p className="text-xs text-blue-600">Net monthly</p><p className="font-semibold">{formatINR(currentSalary.net_monthly)}</p></div>
                  <div><p className="text-xs text-blue-600">Effective from</p><p className="font-semibold">{new Date(currentSalary.effective_from).toLocaleDateString('en-IN')}</p></div>
                </div>
              </div>
            )}

            {ctcAnnual && Number(ctcAnnual) > 0 && (
              <div className="rounded-lg border border-gray-200 bg-gray-50 p-4">
                <h3 className="font-semibold text-gray-800 mb-3">Indicative CTC preview</h3>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-3 text-sm">
                  <div><p className="text-xs text-gray-500">Annual CTC</p><p className="font-semibold">{formatINR(toPaise(ctcAnnual))}</p></div>
                  <div><p className="text-xs text-gray-500">Monthly CTC</p><p className="font-semibold">{formatINR(Math.round(toPaise(ctcAnnual) / 12))}</p></div>
                  <div><p className="text-xs text-gray-500">Basic (40%)</p><p className="font-semibold">{formatINR(Math.round(toPaise(ctcAnnual) / 12 * 0.4))}</p></div>
                </div>
              </div>
            )}
            <div className="flex justify-end">
              <Button
                onClick={submitSalary}
                loading={assignSalary.isPending}
                disabled={!assignEmp || !structId || !ctcAnnual || Number(ctcAnnual) <= 0 || !effectiveFrom}
              >
                {currentSalary ? 'Update Salary' : 'Assign Salary'}
              </Button>
            </div>
          </div>
        )}
      </div>

      <Modal
        open={Boolean(structureModal)}
        onClose={() => setStructureModal(null)}
        title={structureModal?.id ? 'Edit Salary Structure' : 'Create Salary Structure'}
        footer={
          <>
            <Button variant="outline" onClick={() => setStructureModal(null)}>Cancel</Button>
            <Button onClick={saveStructureForm} loading={saveStructure.isPending}>Save Structure</Button>
          </>
        }
      >
        <div className="py-2">
          <Input
            label="Structure Name"
            required
            placeholder="e.g. Full-time Staff"
            value={structureName}
            onChange={(event) => setStructureName(event.target.value)}
          />
        </div>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => removeStructure.mutate(deleteTarget.id)}
        title={`Delete ${deleteTarget?.name || 'salary structure'}?`}
        message="Existing salary history will remain. New assignments will no longer be able to select this structure."
        confirmLabel="Delete"
        variant="danger"
        loading={removeStructure.isPending}
      />
    </div>
  );
}
