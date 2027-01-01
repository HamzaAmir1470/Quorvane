import { redirect } from "next/navigation";
/** The old single legal page now points to the three full documents. */
export default function Legal() { redirect("/terms"); }
