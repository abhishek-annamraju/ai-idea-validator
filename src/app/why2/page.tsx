import { redirect } from "next/navigation";

/** The old address: "Why do you need this?" lives at /need now. */
export default function Why2Page() {
  redirect("/need");
}
