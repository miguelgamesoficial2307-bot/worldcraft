import { SKINS, skinPreview } from "../engine/avatar";

/** Lets the player pick how their character looks. */
export default function SkinPicker({ value, onChange }: { value: number; onChange: (skin: number) => void }) {
  return (
    <div className="grid grid-cols-4 gap-2">
      {SKINS.map((s, i) => (
        <button
          key={s.name}
          type="button"
          aria-pressed={value === i}
          aria-label={`Skin ${s.name}`}
          onClick={() => onChange(i)}
          className={`flex flex-col items-center gap-1 rounded-sm border-2 bg-muted p-1.5 text-xs ${
            value === i ? "border-accent" : "border-border hover:border-primary"
          }`}
        >
          <img src={skinPreview(i)} alt="" className="pixelated h-16 w-8" draggable={false} />
          <span className="w-full truncate text-center">{s.name}</span>
        </button>
      ))}
    </div>
  );
}
