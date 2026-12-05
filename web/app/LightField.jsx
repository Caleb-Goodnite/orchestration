// Animated colored orbs behind every glass surface. This is what makes the
// glass feel "alive" — the specular tint shifts as the orbs drift beneath
// the backdrop blur.
export function LightField() {
  return (
    <div className="light-field" aria-hidden="true">
      <div className="orb o1" />
      <div className="orb o2" />
      <div className="orb o3" />
      <div className="orb o4" />
    </div>
  );
}
