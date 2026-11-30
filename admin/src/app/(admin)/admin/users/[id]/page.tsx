"use client";
import { useParams } from "next/navigation";
import AdminUserDetail from "@/screens/admin/AdminUserDetail";
export default function Page() {
  const { id } = useParams();
  return <AdminUserDetail id={String(id)} />;
}
