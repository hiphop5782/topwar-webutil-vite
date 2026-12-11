import { Component } from "react";
import i18n from "i18next";

export default class ScreenErrorBoundary extends Component {
    state = { failed: false };

    static getDerivedStateFromError() {
        return { failed: true };
    }

    componentDidCatch(error, info) {
        console.error("화면 표시 오류", error, info.componentStack);
    }

    render() {
        if (!this.state.failed) return this.props.children;
        return <section className="alert alert-danger m-3" role="alert">
            <h2>{i18n.t("common:screenError.title")}</h2>
            <p>{i18n.t("common:screenError.description")}</p>
            <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>{i18n.t("common:screenError.reload")}</button>
        </section>;
    }
}
