/* Resolve a catalogue annotation against its original version and segment. */
export function locateOccurrence(item, ref) {
  if (!ref || !item || ref.contentId !== item.id || ref.version !== item.version)
    return {status:"different_source_version"};
  const matches = (item.annotations || []).filter(a => a.id === ref.annotationId);
  if (matches.length !== 1) return {status:"unknown_occurrence"};
  const a = matches[0];
  const segments = (item.segments || []).filter(s => s.id === a.segmentId);
  if (segments.length !== 1 || typeof segments[0].text !== "string")
    return {status:"unknown_segment"};
  const s = segments[0], chars = Array.from(s.text);
  if (!Number.isSafeInteger(a.start) || !Number.isSafeInteger(a.end) ||
      a.start < 0 || a.end <= a.start || a.end > chars.length)
    return {status:"invalid_span"};
  const before = chars.slice(0,a.start).join(""), quote = chars.slice(a.start,a.end).join(""),
        after = chars.slice(a.end).join("");
  if (quote !== a.quote || typeof a.prefix !== "string" || typeof a.suffix !== "string" ||
      !before.endsWith(a.prefix) || !after.startsWith(a.suffix))
    return {status:"source_changed"};
  return {status:"located",contentId:item.id,version:item.version,segmentId:s.id,annotationId:a.id,
    conceptId:a.conceptId||null,quote,scalar:[a.start,a.end],utf16:[before.length,before.length+quote.length]};
}
