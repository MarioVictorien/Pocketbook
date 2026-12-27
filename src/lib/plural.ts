// En français, zéro et un prennent le singulier.
export function plural(count: number, singular: string, pluralForm: string): string {
  if (count < 2) {
    return `${count} ${singular}`;
  }
  return `${count} ${pluralForm}`;
}
