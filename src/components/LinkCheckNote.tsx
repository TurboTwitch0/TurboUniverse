import { Info } from 'lucide-react';
import { getLinkCheck } from '../linkChecks';
import './link-check-note.css';

export default function LinkCheckNote({ url, compact = false }: { url?: string; compact?: boolean }) {
  const check = getLinkCheck(url);
  if (!check) return null;
  return <div className={`link-check-note${compact ? ' is-compact' : ''}`} role="note" title={compact ? check.message : undefined}>
    <Info size={16} aria-hidden="true" />
    <div><strong>{check.label}</strong>{compact ? <small>Checked {check.checkedOn}</small> : <p>{check.message}</p>}</div>
  </div>;
}
