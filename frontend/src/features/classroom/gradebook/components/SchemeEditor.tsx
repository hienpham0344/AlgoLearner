import { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, RefreshCw, X } from 'lucide-react';
import { gradebookApi, gradebookError } from '../api/gradebookApi';
import { gradebookKeys } from '../api/gradebookKeys';
import { formatVietnamTime, formatWeight, gradeItemKey, parseWeightUnits, WEIGHT_TOTAL_UNITS } from '../gradebookUtils';
import type { GradeItemOption, GradeMode, GradeScheme, GradeSchemeItem } from '../types';
import { useGradebookDialog } from './useGradebookDialog';

interface SchemeEditorProps {
  classId: string;
  scheme: GradeScheme;
  options: GradeItemOption[];
  onClose: () => void;
  onReload: () => void;
}

interface DraftItem { option: GradeItemOption; weight: string; required: boolean }

export function SchemeEditor({ classId, scheme, options, onClose, onReload }: SchemeEditorProps) {
  const { panelRef, closeRef } = useGradebookDialog(onClose);
  const client = useQueryClient();
  const [mode, setMode] = useState<GradeMode>(scheme.mode || 'WEIGHTED');
  const [reason, setReason] = useState('');
  const [search, setSearch] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');
  const [rows, setRows] = useState<DraftItem[]>(() => scheme.items.map(item => ({
    option: options.find(option => gradeItemKey(option.sourceType, option.sourceId) === gradeItemKey(item.sourceType, item.sourceId)) || {
      sourceType: item.sourceType, sourceId: item.sourceId, title: `Item ${item.sourceId.slice(0, 8)}`, graded: true, status: 'Configured',
    },
    weight: item.weight === null ? '0.0000' : Number(item.weight).toFixed(4), required: item.required,
  })));

  const available = useMemo(() => options.filter(option => option.title.toLowerCase().includes(search.trim().toLowerCase())
    || option.sourceType.toLowerCase().includes(search.trim().toLowerCase())), [options, search]);
  const weights = rows.map(row => parseWeightUnits(row.weight));
  const invalidWeight = mode === 'WEIGHTED' && weights.some(value => value === null);
  const totalUnits = weights.reduce<number>((sum, value) => sum + (value ?? 0), 0);
  const valid = rows.length > 0 && reason.trim().length > 0 && reason.length <= 500
    && (mode === 'RAW' || (!invalidWeight && totalUnits === WEIGHT_TOTAL_UNITS));

  const preview = useMutation({
    mutationFn: () => gradebookApi.preview(classId, rows.map(row => ({ sourceType: row.option.sourceType, sourceId: row.option.sourceId }))),
    onSuccess: values => {
      const byKey = new Map(values.map(value => [gradeItemKey(value.sourceType, value.sourceId), value]));
      setRows(current => current.map(row => ({ ...row,
        weight: Number(byKey.get(gradeItemKey(row.option.sourceType, row.option.sourceId))?.weight ?? 0).toFixed(4),
      })));
      setError('');
    },
    onError: failure => setError(gradebookError(failure)),
  });
  const apply = useMutation({
    mutationFn: () => {
      const items: GradeSchemeItem[] = rows.map(row => ({ sourceType: row.option.sourceType, sourceId: row.option.sourceId,
        weight: mode === 'RAW' ? 0 : (parseWeightUnits(row.weight) ?? 0) / 10_000, required: row.required }));
      return gradebookApi.apply(classId, { mode, expectedVersion: scheme.version, items, reason: reason.trim() });
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: gradebookKeys.classroom(classId) });
      onClose();
    },
    onError: failure => { setConfirming(false); setError(gradebookError(failure)); },
  });

  const toggle = (option: GradeItemOption) => {
    setConfirming(false);
    setRows(current => current.some(row => gradeItemKey(row.option.sourceType, row.option.sourceId) === gradeItemKey(option.sourceType, option.sourceId))
      ? current.filter(row => gradeItemKey(row.option.sourceType, row.option.sourceId) !== gradeItemKey(option.sourceType, option.sourceId))
      : [...current, { option, weight: '0.0000', required: true }]);
  };

  return <div className="gb-overlay" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <aside ref={panelRef} className="gb-scheme-panel" role="dialog" aria-modal="true" aria-labelledby="gb-scheme-title">
      <header className="gb-panel-header">
        <div>
          <span className="gb-eyebrow">GRADE STRUCTURE · REVISION {scheme.revisionNumber ?? 'NEW'}</span>
          <h2 id="gb-scheme-title">Grade scheme</h2>
          <p>Changes recalculate the class gradebook after you apply them.</p>
        </div>
        <button ref={closeRef} className="gb-icon-button" type="button" aria-label="Close grade scheme" onClick={onClose}><X size={18} /></button>
      </header>
      <div className="gb-panel-body">
        {scheme.createdAt && <p className="gb-scheme-meta">Current revision saved {formatVietnamTime(scheme.createdAt)} ICT</p>}
        <fieldset className="gb-mode-fieldset"><legend>Overall grade mode</legend>
          <div className="gb-mode-options">
            <button type="button" className={mode === 'WEIGHTED' ? 'is-active' : ''} aria-pressed={mode === 'WEIGHTED'} onClick={() => { setMode('WEIGHTED'); setConfirming(false); }}>Weighted <small>Percent allocation</small></button>
            <button type="button" className={mode === 'RAW' ? 'is-active' : ''} aria-pressed={mode === 'RAW'} onClick={() => { setMode('RAW'); setConfirming(false); }}>Raw total <small>Points earned</small></button>
          </div>
        </fieldset>

        <div className="gb-section-heading"><h3>Included items</h3><span>{rows.length} selected</span></div>
        <p className="gb-field-help">Choose graded Assignment and Quiz items. A required item must be resolved before Final Grade appears.</p>
        <label className="gb-search-field"><span className="sr-only">Find grade item</span><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Find an assignment or quiz" /></label>
        <div className="gb-item-picker">
          {available.length === 0 && <p className="gb-panel-state">No items match this search.</p>}
          {available.map(option => {
            const selected = rows.some(row => gradeItemKey(row.option.sourceType, row.option.sourceId) === gradeItemKey(option.sourceType, option.sourceId));
            return <label className="gb-picker-row" key={gradeItemKey(option.sourceType, option.sourceId)} data-disabled={!option.graded}>
              <input type="checkbox" checked={selected} disabled={!option.graded} onChange={() => toggle(option)} />
              <span><strong>{option.title}</strong><small>{option.sourceType === 'QUIZ' ? 'Quiz' : 'Assignment'} · {option.graded ? option.status : 'Ungraded'}</small></span>
              {selected && <Check size={15} aria-hidden="true" />}
            </label>;
          })}
        </div>

        {rows.length > 0 && <div className="gb-selected-items">
          <div className="gb-section-heading"><h3>Allocation</h3>{mode === 'WEIGHTED' && <button type="button" disabled={preview.isPending} onClick={() => preview.mutate()}><RefreshCw size={14} /> Split evenly</button>}</div>
          {rows.map((row, index) => <div className="gb-allocation-row" key={gradeItemKey(row.option.sourceType, row.option.sourceId)}>
            <div><strong>{row.option.title}</strong><span>{row.option.sourceType === 'QUIZ' ? 'Quiz' : 'Assignment'}</span></div>
            {mode === 'WEIGHTED' && <label><span className="sr-only">Weight for {row.option.title}</span><input inputMode="decimal" value={row.weight} onChange={event => setRows(current => current.map((item, position) => position === index ? { ...item, weight: event.target.value } : item))} aria-invalid={parseWeightUnits(row.weight) === null} /><span>%</span></label>}
            <label className="gb-required"><input type="checkbox" checked={row.required} onChange={event => setRows(current => current.map((item, position) => position === index ? { ...item, required: event.target.checked } : item))} /> Required</label>
          </div>)}
          {mode === 'WEIGHTED' && <div className="gb-weight-total" data-valid={!invalidWeight && totalUnits === WEIGHT_TOTAL_UNITS}>
            <span>Total weight</span><strong>{formatWeight(totalUnits)} / 100.0000%</strong>
          </div>}
        </div>}

        <label className="gb-reason-label">Reason for change
          <textarea value={reason} onChange={event => setReason(event.target.value)} maxLength={500} rows={3} placeholder="Explain this grade structure change" />
          <small>Recorded with the new revision · {reason.length}/500</small>
        </label>
        {error && <div className="gb-form-error" role="alert">{error}{error.includes('changed since') && <button type="button" onClick={onReload}>Reload current scheme</button>}</div>}
        {confirming && <div className="gb-confirm" role="group" aria-label="Confirm grade scheme">
          <strong>Apply revision to this class?</strong>
          <p>{mode === 'WEIGHTED' ? 'Weighted' : 'Raw total'} · {rows.length} items. Existing submissions and grade history are preserved.</p>
          <div><button type="button" onClick={() => setConfirming(false)}>Review again</button><button type="button" disabled={apply.isPending} onClick={() => apply.mutate()}>{apply.isPending ? 'Applying…' : 'Confirm and apply'}</button></div>
        </div>}
      </div>
      {!confirming && <footer className="gb-panel-footer"><button type="button" onClick={onClose}>Cancel</button><button type="button" disabled={!valid || preview.isPending} onClick={() => { setError(''); setConfirming(true); }}>Review changes</button></footer>}
    </aside>
  </div>;
}
