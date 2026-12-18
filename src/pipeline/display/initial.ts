export function capitalizeInitial(value: string): string {
  const initial = value[0];
  return initial ? initial.toUpperCase() + value.substring(1) : value;
}
