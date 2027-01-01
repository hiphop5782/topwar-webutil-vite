import { useRef, useState } from "react";
import { toast } from "react-toastify";
import { useFirebase } from "@src/hooks/useFirebase";
import { choiceColor } from "./voteColors";

export default function VoteChoiceColors({ uuid, vote, access, disabled, onBusy }) {
    const { updateVoteChoiceColor } = useFirebase();
    const [drafts, setDrafts] = useState({});
    const [saving, setSaving] = useState(false);
    const busy = useRef(false);
    const save = async choice => {
        if (busy.current || disabled || !access) return;
        busy.current = true; setSaving(true); onBusy?.(true);
        try {
            await updateVoteChoiceColor(uuid, access.password, choice.no, drafts[choice.no]);
            setDrafts(previous => { const next = { ...previous }; delete next[choice.no]; return next; });
            toast.success("항목 색상을 저장했습니다.");
        } catch (error) { toast.error(error.message || "색상을 저장하지 못했습니다."); }
        finally { busy.current = false; setSaving(false); onBusy?.(false); }
    };
    return <fieldset className="border rounded p-3 mt-3" disabled={disabled || saving}>
        <legend className="float-none w-auto fs-6 px-2">항목별 색상 변경</legend>
        {vote.choices.map((choice, index) => <div key={choice.no} className="d-flex align-items-center gap-2 mb-2">
            <label className="d-flex align-items-center gap-2 flex-grow-1">
                <input type="color" className="form-control form-control-color flex-shrink-0" value={drafts[choice.no] ?? choiceColor(choice, index)} onChange={event => setDrafts(previous => ({ ...previous, [choice.no]: event.target.value }))} />
                <span>{choice.content}</span>
            </label>
            <button type="button" className="btn btn-sm btn-outline-primary flex-shrink-0" disabled={!drafts[choice.no] || drafts[choice.no] === choiceColor(choice, index)} onClick={() => save(choice)}>색상 저장</button>
        </div>)}
    </fieldset>;
}
