/* Sibling-variant placeholder.

   TempleNightScene reaches its sibling worlds through lazy imports, so the
   bundler has to be able to resolve these module paths even though the
   configured variant is "temple-night". Only the temple-night renderer is
   part of this project's registered source bundle, so this module stands in
   for the "lake-louise" variant and is never evaluated at runtime while the
   configured variant is unchanged.

   To add this world for real, register its own source files from ThreeUI and
   replace this file with that exact source. */

export function LakeLouiseScene({ className = "" }: { className?: string }) {
  return (
    <div className={`lake-louise-scene${className ? ` ${className}` : ""}`} data-state="unavailable">
      <p role="status">
        The Lake Louise world is not part of this project&rsquo;s registered source bundle.
      </p>
    </div>
  );
}
