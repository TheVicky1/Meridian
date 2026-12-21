"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect } from "react";

/** An agent's page is its behaviour; keep /agents/<id> links working. */
export default function AgentRedirect() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  useEffect(() => {
    router.replace(`/behaviour/${id}`);
  }, [id, router]);
  return <main className="dp" aria-busy="true" />;
}
