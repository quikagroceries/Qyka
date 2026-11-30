"use client";
import { useParams } from "next/navigation";
import AdminMarketChangeDetail from "@/screens/admin/AdminMarketChangeDetail";
export default function Page() {
  const { id } = useParams();
  return <AdminMarketChangeDetail id={String(id)} />;
}
