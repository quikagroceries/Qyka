"use client";
import { useParams } from "next/navigation";
import AdminMarketMeasure from "@/screens/admin/AdminMarketMeasure";
export default function Page() {
  const { id } = useParams();
  return <AdminMarketMeasure id={String(id)} />;
}
