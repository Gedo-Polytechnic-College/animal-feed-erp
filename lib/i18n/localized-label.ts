/**
 * Admin-editable master-data lookup rows (animal_categories,
 * animal_breed_types, animal_stages, nutrient_definitions) carry both
 * label_en (required) and label_om (nullable until a human translates
 * it, per 0036/0132's own comments) -- this picks the right one for the
 * caller's locale, falling back to label_en when label_om is still null.
 */
export function localizedLabel(row: { label_en: string; label_om: string | null }, locale: string): string {
  return locale === "om" ? (row.label_om ?? row.label_en) : row.label_en;
}
