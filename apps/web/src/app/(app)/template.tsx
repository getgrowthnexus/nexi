/** Re-mounts on every navigation, so each page gets one soft entrance. */
export default function AppTemplate({ children }: { children: React.ReactNode }) {
  return <div className="nexi-enter">{children}</div>;
}
