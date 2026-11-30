"use client";
import { useParams } from "next/navigation";
import AdminAgentDetail from "@/screens/admin/AdminAgentDetail";
export default function Page() {
  const { id } = useParams();
  return <AdminAgentDetail id={String(id)} />;
}
