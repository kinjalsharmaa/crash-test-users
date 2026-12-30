export const Severity = ({ level }: { level: 'serious' | 'medium' | 'small' }) => <span className={`sv ${level}`}><i />{level[0]!.toUpperCase() + level.slice(1)}</span>;
