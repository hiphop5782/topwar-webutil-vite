import { useTranslation } from 'react-i18next';
import LanguageRouterLink from '@src/components/template/LanguageRouterLink';

export default function ChatDataResult({ result }) {
    const { t } = useTranslation('viewer');
    return <div className="chatbot-data-result">
        {result.rows?.length > 0 && <div className="chatbot-data-table" tabIndex={0} role="region" aria-label={t('chatbot.data.table')}><table><thead><tr>{result.columns.map(column => <th key={column}>{column}</th>)}</tr></thead><tbody>{result.rows.map((row, index) => <tr key={index}>{row.map((value, column) => <td key={column}>{value ?? t('chatbot.data.notCollected')}</td>)}</tr>)}</tbody></table></div>}
        {result.notes?.map(note => <p className="chatbot-data-note" key={note}>{note}</p>)}
        {result.sources?.length > 0 && <details className="chatbot-data-sources"><summary>{t('chatbot.data.sources', { count: result.sources.length })}</summary><ul>{result.sources.map(source => <li key={source.path}>{source.label}<br /><small>{source.path} · {source.at || t('chatbot.data.noTimestamp')}</small></li>)}</ul></details>}
        <div className="chatbot-data-links">{result.links?.map(link => <LanguageRouterLink key={link.path} to={link.path}>{link.label} ↗</LanguageRouterLink>)}</div>
    </div>;
}
