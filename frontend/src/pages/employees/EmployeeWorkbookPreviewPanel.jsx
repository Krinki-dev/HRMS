import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'react-hot-toast';
import { employeeApi } from '../../services/employeeApi';
import { Button } from '../../components/ui/Common';

const MODES = [
  { value: 'create-only', label: 'Create-only import', detail: 'Create new employees and related details atomically. A different approver must commit.' },
  { value: 'update-only', label: 'Update-only import', detail: 'Update existing employees only. Child rows require Record IDs and a different approver must commit.' },
  { value: 'upsert', label: 'Upsert import', detail: 'Update matching employees, create missing employees, and update/create child rows. A different approver must commit.' },
];

export default function EmployeeWorkbookPreviewPanel() {
  const [file, setFile] = useState(null);
  const [mode, setMode] = useState('create-only');
  const [preview, setPreview] = useState(null);
  const [fileError, setFileError] = useState('');

  const downloadMutation = useMutation({
    mutationFn: () => employeeApi.downloadWorkbookTemplate(),
    onError: (error) => toast.error(error.response?.data?.message || 'Could not download the workbook template.'),
  });

  const exportMutation = useMutation({
    mutationFn: () => employeeApi.exportWorkbook(),
    onError: (error) => toast.error(error.response?.data?.message || 'Could not export the employee workbook.'),
  });

  const commitMutation = useMutation({
    mutationFn: () => employeeApi.commitWorkbook(file, mode, preview?.fileDigest, preview?.previewToken),
    onSuccess: (data) => {
      toast.success('Workbook import committed: ' + (data?.created || 0) + ' created, ' + (data?.updated || 0) + ' updated.');
      setPreview(null);
      setFile(null);
    },
    onError: (error) => toast.error(error.response?.data?.message || 'Workbook import failed. No partial import was committed.'),
  });

  const previewMutation = useMutation({
    mutationFn: () => employeeApi.previewWorkbook(file, mode),
    onSuccess: (data) => {
      setPreview(data);
      toast.success('Workbook preview generated. No employee data was changed.');
    },
    onError: (error) => {
      setPreview(null);
      toast.error(error.response?.data?.message || 'Workbook preview failed. Check the file and try again.');
    },
  });

  function selectFile(nextFile) {
    setPreview(null);
    setFileError('');
    if (!nextFile) {
      setFile(null);
      return;
    }
    if (!nextFile.name.toLowerCase().endsWith('.xlsx')) {
      setFile(null);
      setFileError('Select an Excel .xlsx workbook.');
      return;
    }
    if (nextFile.size > 10 * 1024 * 1024) {
      setFile(null);
      setFileError('The workbook must be 10 MB or smaller.');
      return;
    }
    setFile(nextFile);
  }

  const counts = preview?.sheetCounts && typeof preview.sheetCounts === 'object'
    ? Object.entries(preview.sheetCounts)
    : [];
  const errors = Array.isArray(preview?.errors) ? preview.errors : [];

  return (
    <section className="bg-white rounded-xl border border-blue-200 p-5 mb-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-gray-900">Excel workbook import</h2>
            <span className="text-[11px] font-semibold rounded-full bg-blue-50 text-blue-700 px-2 py-1">Preview + atomic import</span>
          </div>
          <p className="text-sm text-gray-600 mt-1">
            Use the multi-sheet .xlsx template to import and export employee, contact, address, family, education and previous-employment records.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => exportMutation.mutate()} disabled={exportMutation.isPending}>
          {exportMutation.isPending ? 'Exporting…' : 'Export XLSX'}
        </Button>
        <Button
          variant="outline"
          onClick={() => downloadMutation.mutate()}
          disabled={downloadMutation.isPending}
        >
          {downloadMutation.isPending ? 'Preparing…' : 'Download XLSX template'}
        </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-[1fr_1.4fr_auto] gap-3 items-end">
        <label className="block">
          <span className="block text-xs font-semibold text-gray-700 mb-1">Validation profile</span>
          <select
            value={mode}
            onChange={(event) => { setMode(event.target.value); setPreview(null); }}
            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm bg-white"
          >
            {MODES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
          <span className="block text-xs text-gray-500 mt-1">{MODES.find((item) => item.value === mode)?.detail}</span>
        </label>

        <label className="block">
          <span className="block text-xs font-semibold text-gray-700 mb-1">Excel workbook</span>
          <input
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            onChange={(event) => selectFile(event.target.files?.[0] || null)}
            className="block w-full text-sm text-gray-700 file:mr-3 file:rounded-md file:border-0 file:bg-gray-100 file:px-3 file:py-2 file:text-xs file:font-semibold"
          />
          <span className="block text-xs text-gray-500 mt-1">{file ? `${file.name} · ${(file.size / 1024).toFixed(0)} KB` : 'Maximum size: 10 MB'}</span>
        </label>

        <Button
          onClick={() => previewMutation.mutate()}
          disabled={!file || previewMutation.isPending}
        >
          {previewMutation.isPending ? 'Validating…' : 'Preview workbook'}
        </Button>
      </div>

      {fileError && <p className="text-sm text-red-600">{fileError}</p>}

      <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900">
        Create-only, update-only and upsert are supported. Every import requires a different user with Employees Edit permission to approve and commit; the preview token expires after 15 minutes. Blank optional employee cells preserve existing values. Child rows update by Record ID; without a Record ID, upsert matches defined employee-scoped child keys or creates a new row. Family disability-status values require separate sensitive-data edit permission. Keep IdentityVerification, EmploymentLifecycle, DocumentsIndex and ReferenceData empty. Commit limit: 1,000 employees / 5,000 total rows.
      </div>

      {preview && (
        <div className="border-t border-gray-100 pt-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`text-xs font-bold rounded-full px-2.5 py-1 ${preview.valid ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
              {preview.valid ? 'Validation passed' : 'Validation errors found'}
            </span>
            <span className="text-xs text-gray-600">{preview.rowCount || 0} data rows · {preview.errorCount || errors.length} errors</span>
            <span className="text-xs text-gray-500">Validation profile: {preview.mode || mode}</span>
            {preview.mode !== 'create-only' && <span className="text-xs text-gray-600">{preview.existingEmployees || 0} existing · {preview.newEmployees || 0} new</span>}
          </div>

          {counts.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
              {counts.map(([sheet, count]) => (
                <div key={sheet} className="rounded-lg bg-gray-50 border border-gray-100 px-3 py-2">
                  <p className="text-[11px] text-gray-500">{sheet}</p>
                  <p className="text-lg font-bold text-gray-900 tabular-nums">{count}</p>
                </div>
              ))}
            </div>
          )}

          {errors.length > 0 ? (
            <div className="max-h-72 overflow-auto border border-red-100 rounded-lg">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-red-50 text-red-800">
                  <tr>
                    <th className="text-left px-3 py-2">Sheet</th>
                    <th className="text-left px-3 py-2">Row</th>
                    <th className="text-left px-3 py-2">Column</th>
                    <th className="text-left px-3 py-2">Issue</th>
                  </tr>
                </thead>
                <tbody>
                  {errors.map((error, index) => (
                    <tr key={`${error.sheet || 'workbook'}-${error.row || 0}-${error.field || ''}-${index}`} className="border-t border-red-50">
                      <td className="px-3 py-2">{error.sheet || 'Workbook'}</td>
                      <td className="px-3 py-2 tabular-nums">{error.row ?? '—'}</td>
                      <td className="px-3 py-2">{error.field || '—'}</td>
                      <td className="px-3 py-2 text-red-700">{error.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-green-700">No validation errors found in the uploaded workbook.</p>
          )}

          {preview.commitReason && (
            <p className="text-xs text-amber-800">{preview.commitReason}</p>
          )}
          {preview.commitSupported && preview.valid && (
            <div className="flex justify-end">
              <Button onClick={() => commitMutation.mutate()} disabled={commitMutation.isPending || !file || (preview.approvalRequired && !preview.previewToken)}>
                {commitMutation.isPending ? 'Importing atomically…' : (preview.approvalRequired ? 'Approve & commit ' : 'Commit ') + (preview.sheetCounts?.Employees || 0) + ' employees'}
              </Button>
            </div>
          )}
          {preview.fileDigest && (
            <p className="text-[11px] text-gray-500 break-all">
              SHA-256 file digest: <code>{preview.fileDigest}</code>
            </p>
          )}
        </div>
      )}
    </section>
  );
}
