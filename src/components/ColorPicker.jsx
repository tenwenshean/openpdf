export const SWATCHES = ['#111827', '#1d4ed8', '#0b2a6f', '#dc2626', '#059669', '#7c3aed', '#ea580c', '#6b7280'];

export default function ColorPicker({ value, onChange, swatches = SWATCHES, label = 'Colour' }) {
  return (
    <div className="colors" role="radiogroup" aria-label={label}>
      {swatches.map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={value.toLowerCase() === c}
          aria-label={c}
          className={`swatch ${value.toLowerCase() === c ? 'on' : ''}`}
          style={{ background: c }}
          onClick={() => onChange(c)}
        />
      ))}
      <label className="swatch custom" title="Custom colour" style={{ background: swatches.includes(value.toLowerCase()) ? undefined : value }}>
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} aria-label="Custom colour" />
        <span>+</span>
      </label>
    </div>
  );
}
