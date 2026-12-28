export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`font-display font-bold tracking-wide ${className}`}>
      <span className="text-primary">World</span>
      <span className="text-accent">Craft</span>
    </span>
  );
}
