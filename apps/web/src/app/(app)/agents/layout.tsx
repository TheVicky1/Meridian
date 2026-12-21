import { Suspense } from "react";
import { AgentsList } from "./AgentsList";

export default function AgentsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Suspense fallback={null}>
        <AgentsList />
      </Suspense>
      <Suspense fallback={null}>{children}</Suspense>
    </>
  );
}
