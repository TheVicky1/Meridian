import { ProtectList } from "./ProtectList";

export default function ProtectLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <ProtectList />
      {children}
    </>
  );
}
