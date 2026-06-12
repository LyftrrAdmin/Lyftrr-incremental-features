interface SettingsPlaceholderProps {
  title: string;
  description: string;
}

export function SettingsPlaceholder({ title, description }: SettingsPlaceholderProps) {
  return (
    <div className="px-8 py-8">
      <header className="mb-8">
        <h1 className="font-display text-2xl font-bold text-text-primary">{title}</h1>
        <p className="mt-1 text-sm text-text-secondary">{description}</p>
      </header>
      <div className="rounded-card border border-white/[0.08] bg-elevated px-6 py-10 text-center">
        <p className="text-sm text-text-secondary">This section is coming soon.</p>
      </div>
    </div>
  );
}
