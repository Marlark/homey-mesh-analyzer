export default function TimeSlider({
  timestamps, selected, onSelect, t,
}) {
  if (timestamps.length < 2) return null;
  const found = timestamps.indexOf(selected);
  const index = found === -1 ? timestamps.length - 1 : found;

  return (
    <label className="block text-sm">
      <span className="flex justify-between text-slate-600">
        <span>{t('ui.history')}</span>
        <span>
          {new Date(selected).toLocaleString()}
          {index === timestamps.length - 1 && ` (${t('ui.latest')})`}
        </span>
      </span>
      <input
        // Uncontrolled while dragging. A new selection resets the position.
        key={`${selected}-${timestamps.length}`}
        type="range"
        min="0"
        max={timestamps.length - 1}
        defaultValue={index}
        onPointerUp={(e) => onSelect(timestamps[Number(e.currentTarget.value)])}
        onKeyUp={(e) => onSelect(timestamps[Number(e.currentTarget.value)])}
        className="w-full"
      />
    </label>
  );
}
