import { data } from "react-router";

export const loader = () => {
  throw data(null, { status: 404 }) as unknown as Error;
};
export default function Missing() {
  return null;
}
