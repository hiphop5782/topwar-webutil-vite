import { useTranslation } from "react-i18next";

// 데이터 로드 실패 안내. onRetry가 있으면 새로고침 없이 다시 불러오는 버튼을 보여 준다.
export default function DataLoadError({ message, detail, onRetry, className = "" }) {
    const { t } = useTranslation("viewer");

    return (
        <div role="alert" className={`alert alert-danger d-flex flex-column flex-sm-row align-items-sm-center justify-content-between gap-2 ${className}`.trim()}>
            <div>
                <div>{message ?? t("DataLoadError.message")}</div>
                {detail && <small className="d-block text-break opacity-75">{detail}</small>}
            </div>
            {onRetry && (
                <button type="button" className="btn btn-light btn-sm text-nowrap align-self-start align-self-sm-center" onClick={onRetry}>
                    {t("DataLoadError.retry")}
                </button>
            )}
        </div>
    );
}
