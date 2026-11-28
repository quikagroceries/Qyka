"use client";
import { useParams } from "next/navigation";
import AdminApplicationDetail from "@/screens/admin/AdminApplicationDetail";
export default function Page() {
  const { id } = useParams();
  return <AdminApplicationDetail id={String(id)} />;
}
