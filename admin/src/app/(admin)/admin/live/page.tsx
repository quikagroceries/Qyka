// RIDERS OFF: the live map only shows riders. To bring it back, delete the redirect and uncomment the rest.
import { redirect } from "next/navigation";

// "use client";
// import AdminLive from "@/screens/admin/AdminLive";
// export default function Page() { return <AdminLive />; }
export default function Page() {
  redirect("/admin");
}
