import { useTranslation } from "react-i18next";


/*
 * Explanation shown under a calculator: what it is, how to use it, how it calculates, an example and an FAQ.
 * The whole text comes from viewer.json `calculatorGuide.<name>` so every language keeps the same structure:
 * { title, intro: [], sections: [{ title, text?: [], list?: [], ordered? }], faqTitle, faq: [{ question, answer }] }
 */
export default function CalculatorGuide({ name }) {
    const { t } = useTranslation("viewer");
    const guide = t(`calculatorGuide.${name}`, { returnObjects: true });

    if (!guide || typeof guide !== "object") return null;

    return (
        <section className="container my-5" aria-labelledby={`calculator-guide-${name}`}>
            <article className="card border-0 shadow-sm">
                <div className="card-body p-4 p-lg-5 text-start">
                    <h2 id={`calculator-guide-${name}`} className="h3 fw-bold mb-3">{guide.title}</h2>
                    {guide.intro?.map(text => <p key={text}>{text}</p>)}

                    {guide.sections?.map(section => {
                        const List = section.ordered ? "ol" : "ul";
                        return (
                            <div key={section.title}>
                                <hr className="my-4" />
                                <h2 className="h4 fw-bold">{section.title}</h2>
                                {section.text?.map(text => <p key={text}>{text}</p>)}
                                {section.list && <List className="lh-lg mb-0">{section.list.map(item => <li key={item}>{item}</li>)}</List>}
                            </div>
                        );
                    })}

                    {guide.faq?.length > 0 && <>
                        <hr className="my-4" />
                        <h2 className="h4 fw-bold mb-3">{guide.faqTitle}</h2>
                        {guide.faq.map(({ question, answer }) => (
                            <div key={question} className="mb-3">
                                <h3 className="h6 fw-bold mb-1">{question}</h3>
                                <p className="mb-0">{answer}</p>
                            </div>
                        ))}
                    </>}
                </div>
            </article>
        </section>
    );
}
