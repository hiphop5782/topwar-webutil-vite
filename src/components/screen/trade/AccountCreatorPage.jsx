import { RecoilRoot } from "recoil";
import AccountCreator from "./AccountCreator";

// Recoil is only used here, so it loads with this page's chunk.
export default function AccountCreatorPage() {
    return <RecoilRoot><AccountCreator /></RecoilRoot>;
}
