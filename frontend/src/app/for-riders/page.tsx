import { redirect } from "next/navigation";

// RIDERS OFF: the rider page is commented out for now; old links to it go to the home page. To bring it back, delete the
// redirect and uncomment the rest (and search the site for "RIDERS OFF").

// import ForRiders from "@/screens/marketing/ForRiders";
//
// export const metadata = {
//   title: "For Riders — Qyka Groceries",
//   description:
//     "Deliver market hauls and earn on your own schedule. Apply to become a Qyka delivery rider.",
// };
//
// export default function ForRidersPage() {
//   return <ForRiders />;
// }

export default function ForRidersPage() {
  redirect("/");
}
