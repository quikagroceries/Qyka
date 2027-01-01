// RIDERS OFF: Qyka isn't using riders for now; old links go to the overview. To bring them back, delete the redirect and
// uncomment the rest (and search the admin for "RIDERS OFF").
import { redirect } from "next/navigation";

// "use client";
// import AdminRiders from "@/screens/admin/AdminRiders";
// export default function Page() { return <AdminRiders />; }
export default function Page() {
  redirect("/admin");
}
