import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { FileSpreadsheet, Upload } from 'lucide-react';
import { monthLabel, todayISO } from '../../../shared/calc';
import { Button, Card, ErrorBox, Input, PageHeader, Select } from '../components/ui';
import { api, type PreviewResponse } from '../lib/api';
import { useAppState } from '../lib/app-state';
import { dm, dmy, money, n } from '../lib/format';

function nextMonthId() {
  const t = todayISO();
  const [y, m] = t.split('-').map(Number);
  const d = new Date(y, m - 1 + (Number(t.slice(8)) > 20 ? 1 : 0), 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function ImportPage() {
  const { months, setMonthId } = useAppState();
  const qc = useQueryClient();
  const nav = useNavigate();
  const [monthId, setMonth] = useState(nextMonthId());
  const [supply, setSupply] = useState<File | null>(null);
  const [delivery, setDelivery] = useState<File | null>(null);
  const [sheet, setSheet] = useState('');
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [applyMes, setApplyMes] = useState(false);
  const [onlyIssues, setOnlyIssues] = useState(false);

  const previewM = useMutation({
    mutationFn: (sheetName?: string) => {
      const fd = new FormData();
      fd.append('monthId', monthId);
      if (supply) fd.append('supply', supply);
      if (delivery) fd.append('delivery', delivery);
      if (sheetName) fd.append('supplySheet', sheetName);
      return api.preview(fd);
    },
    onSuccess: (p) => {
      setPreview(p);
      setSheet(p.supplySheet);
    },
  });

  const commitM = useMutation({
    mutationFn: () => api.commit(preview!, applyMes),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['months'] });
      await qc.invalidateQueries({ queryKey: ['board'] });
      setMonthId(monthId);
      nav('/board');
    },
  });

  const exists = months.some((m) => m.id === monthId);
  const rows = preview ? (onlyIssues ? preview.rows.filter((r) => r.issues.length) : preview.rows) : [];
  const sum = (k: 'fcInternal' | 'fcCustomer' | 'openingStock') => preview?.rows.reduce((t, r) => t + (r[k] ?? 0), 0) ?? 0;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Import đầu tháng"
        description="Tải lịch trả hàng SX nhà máy và FC tháng để tạo kế hoạch. Import lại cùng tháng sẽ cập nhật kế hoạch, giữ nguyên số đã nhập hằng ngày."
      />
      <Card title="Chọn tháng và file">
        <div className="grid gap-4 md:grid-cols-3">
          <label className="block text-sm">
            <span className="text-slate-600">Tháng kế hoạch</span>
            <Input type="month" value={monthId} onChange={(e) => { setMonth(e.target.value); setPreview(null); }} className="mt-1 block w-full" />
            {exists && <span className="mt-1 block text-xs text-amber-700">Tháng này đã có dữ liệu: import lại sẽ cập nhật kế hoạch, giữ nguyên số đã nhập hằng ngày.</span>}
          </label>
          <FilePick
            label="File 1 – Lịch trả hàng SX nhà máy (bắt buộc)"
            hint="Mã hàng, số lượng, ngày dự kiến trả, lịch cập nhật"
            file={delivery}
            onChange={(f) => { setDelivery(f); setPreview(null); }}
          />
          <FilePick
            label="File 2 – FC tháng (bắt buộc)"
            hint="Khách hàng, mã hàng, số lượng FC, giá trị"
            file={supply}
            onChange={(f) => { setSupply(f); setPreview(null); }}
          />
        </div>
        <div className="mt-4 flex items-center gap-3">
          <Button onClick={() => previewM.mutate(undefined)} disabled={!supply || !delivery || !monthId || previewM.isPending}>
            <Upload size={16} /> {previewM.isPending ? 'Đang đọc file…' : 'Đọc file & xem trước'}
          </Button>
          <ErrorBox error={previewM.error} />
        </div>
      </Card>

      {preview && (
        <Card
          title={`Xem trước ${monthLabel(preview.monthId)}: ${preview.rows.length} dòng kế hoạch`}
          actions={
            <>
              {preview.supplySheets.length > 1 && (
                <label className="flex items-center gap-2 text-sm text-slate-600">
                  Sheet
                  <Select value={sheet} onChange={(e) => { setSheet(e.target.value); previewM.mutate(e.target.value); }}>
                    {preview.supplySheets.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </Select>
                </label>
              )}
              <Button onClick={() => commitM.mutate()} disabled={commitM.isPending || !preview.rows.length}>
                {commitM.isPending ? 'Đang lưu…' : exists ? 'Cập nhật kế hoạch' : 'Lưu kế hoạch tháng'}
              </Button>
            </>
          }
        >
          <ErrorBox error={commitM.error} />
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="text-sm">
              <div className="mb-1 font-medium">Cột đã nhận diện (sheet "{preview.supplySheet}")</div>
              <ul className="space-y-0.5 text-xs text-slate-600">
                {Object.entries(preview.supplyColumns).map(([k, v]) => (
                  <li key={k}>
                    <b>{k}:</b> {v}
                  </li>
                ))}
                {preview.deliverySheet && (
                  <li>
                    <b>Lịch trả hàng:</b> sheet "{preview.deliverySheet}"
                  </li>
                )}
              </ul>
            </div>
            <div className="text-sm">
              <div className="mb-1 font-medium">Tổng</div>
              <ul className="space-y-0.5 text-xs text-slate-600">
                <li>FC nội bộ: <b>{n(sum('fcInternal'))}</b> ({money(preview.rows.reduce((t, r) => t + r.fcInternal * r.price, 0))})</li>
                <li>FC khách hàng: <b>{n(sum('fcCustomer'))}</b></li>
                <li>Tồn đầu kỳ: <b>{preview.rows.some((r) => r.openingStock != null) ? n(sum('openingStock')) : 'không có trong file'}</b></li>
                <li>Lịch SX: <b>{n(preview.rows.reduce((t, r) => t + r.batches.reduce((a, b) => a + b.qty, 0), 0))}</b></li>
                <li>Khách: {[...new Set(preview.rows.map((r) => r.customer))].join(', ')}</li>
              </ul>
              {preview.mesDeliveries.length > 0 && (
                <label className="mt-2 flex items-center gap-2 text-xs">
                  <input type="checkbox" checked={applyMes} onChange={(e) => setApplyMes(e.target.checked)} />
                  Điền sẵn "Trả thực tế" từ dữ liệu MES ({preview.mesDeliveries.length} dòng theo ngày)
                </label>
              )}
            </div>
            <div className="text-sm">
              <div className="mb-1 font-medium">Lưu ý</div>
              {preview.warnings.length ? (
                <ul className="list-disc space-y-0.5 pl-4 text-xs text-amber-800">
                  {preview.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              ) : (
                <div className="text-xs text-slate-500">Không có</div>
              )}
            </div>
          </div>

          <div className="mt-4 mb-2 flex items-center gap-3">
            <label className="flex items-center gap-1.5 text-sm text-slate-600">
              <input type="checkbox" checked={onlyIssues} onChange={(e) => setOnlyIssues(e.target.checked)} />
              Chỉ dòng cần kiểm tra ({preview.rows.filter((r) => r.issues.length).length})
            </label>
          </div>
          <div className="max-h-[520px] overflow-auto rounded-lg border border-slate-200">
            <table className="tbl w-full">
              <thead>
                <tr>
                  <th>Khách</th>
                  <th>Mã hàng</th>
                  <th>Tên hàng</th>
                  <th className="num">Giá</th>
                  <th className="num">Tồn đầu</th>
                  <th className="num">FC KH</th>
                  <th className="num">FC nội bộ</th>
                  <th>Lịch SX</th>
                  <th>Lịch trả NM</th>
                  <th>Cần kiểm tra</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={`${r.customer}|${r.productCode}`} className={r.issues.length ? 'bg-amber-50/60' : ''}>
                    <td className="text-xs">{r.customer}</td>
                    <td className="font-mono text-xs">
                      {r.productCode}
                      {r.isKey && <span className="ml-1 rounded bg-violet-100 px-1 text-[10px] text-violet-700">KEY</span>}
                    </td>
                    <td className="max-w-72 truncate" title={r.productName}>{r.productName}</td>
                    <td className="num">{n(r.price)}</td>
                    <td className="num">{n(r.openingStock)}</td>
                    <td className="num">{n(r.fcCustomer)}</td>
                    <td className="num">{n(r.fcInternal)}</td>
                    <td className="text-xs">{r.batches.map((b) => `${n(b.qty)} (${b.date ? dm(b.date) : '?'})`).join(', ') || '–'}</td>
                    <td className="text-xs">{r.factoryReturnQty != null ? `${n(r.factoryReturnQty)} · ${dmy(r.factoryReturnDate)}` : '–'}</td>
                    <td className="whitespace-normal text-xs text-amber-800">{r.issues.join('; ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}

function FilePick({ label, hint, file, onChange }: { label: string; hint: string; file: File | null; onChange: (f: File | null) => void }) {
  return (
    <label className="block cursor-pointer text-sm">
      <span className="text-slate-600">{label}</span>
      <div className="mt-1 flex items-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 hover:border-brand-500 hover:bg-brand-50">
        <FileSpreadsheet size={18} className="text-emerald-600" />
        <span className="truncate">{file ? file.name : 'Chọn file .xlsx'}</span>
      </div>
      <span className="text-xs text-slate-400">{hint}</span>
      <input type="file" accept=".xlsx,.xlsm" className="hidden" onChange={(e) => onChange(e.target.files?.[0] ?? null)} />
    </label>
  );
}
