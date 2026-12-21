import { AlarmsList } from "./AlarmsList";

export default function AlarmsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <AlarmsList />
      {children}
    </>
  );
}
