import { ReplayList } from "./ReplayList";

export default function ReplayLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <ReplayList />
      {children}
    </>
  );
}
