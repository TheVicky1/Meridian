import { Suspense } from "react";
import { SessionsList } from "./SessionsList";

export default function SessionsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Suspense fallback={null}>
        <SessionsList />
      </Suspense>
      <Suspense fallback={null}>{children}</Suspense>
    </>
  );
}
