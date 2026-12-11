import { lazy, Suspense, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeRaw from "rehype-raw";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { vscDarkPlus } from "react-syntax-highlighter/dist/esm/styles/prism";
import { useTranslation } from "react-i18next";
// import { ko, enUS, ja } from "date-fns/locale";
import LanguageRouterLink from "@src/components/template/LanguageRouterLink";
import { FaChevronLeft, FaChevronRight, FaList } from "react-icons/fa6";
import rehypeSlug from "rehype-slug";
import rehypeKatex from "rehype-katex";

import "katex/dist/katex.min.css";
import "./MarkdownRenderer.css";
import ResearchHub from './ResearchHub';
import SEO from "@src/components/template/SEO";
import PageNotFound from "@src/components/error/PageNotFound";
import { publicPosts } from './publicPosts';
import { postAssetUrl } from './postAssets';

// const localeMap = { ko, en: enUS, ja };

// Live widgets a post can place with a custom tag, e.g. <thief-zone-map></thief-zone-map>. Loaded only by posts that use them.
const ThiefHeatmapCard = lazy(() => import("@src/components/screen/home/ThiefHeatmapCard"));

// ✅ 리딩 바 (내부 상태 격리)
const ReadingBar = () => {
    const [width, setWidth] = useState(0);
    useEffect(() => {
        const handleScroll = () => {
            const totalHeight = document.documentElement.scrollHeight - window.innerHeight;
            const currentScroll = window.scrollY;
            if (totalHeight <= 0) return;
            setWidth((currentScroll / totalHeight) * 100);
        };
        window.addEventListener("scroll", handleScroll);
        return () => window.removeEventListener("scroll", handleScroll);
    }, []);

    return (
        <div style={{ width: '100%', height: '4px', backgroundColor: 'rgba(0,0,0,0.05)' }}>
            <div style={{
                width: `${width}%`, height: '100%',
                background: 'linear-gradient(90deg, #4facfe 0%, #00f2fe 100%)',
                transition: 'width 0.1s ease-out'
            }} />
        </div>
    );
};

export default function Post() {
    const { folder } = useParams();
    const { t } = useTranslation();
    const currentIndex = publicPosts.findIndex(post => post.folder === folder);
    const post = publicPosts[currentIndex];
    const pagination = {
        prev: publicPosts[currentIndex - 1],
        next: publicPosts[currentIndex + 1],
    };

    useEffect(() => {
        window.scrollTo(0, 0);
    }, [folder]);

    if (!post) return <PageNotFound />;

    return (<>
        <SEO
            title={t("seo:post.detail.title", {
                postTitle: post.attributes.title || folder,
            })}
            description={post.attributes.description}
            type="article"
        />

        <div className="container-fluid p-0">
            {/* 1. Sticky 헤더 섹션: 우측 끝 버튼 배치 */}
            <div className="sticky-top bg-white border-bottom shadow-sm" style={{ top: '56px', zIndex: 1020 }}>
                <div className="container-fluid py-2" style={{ maxWidth: '1000px' }}>
                    <div className="d-flex justify-content-between align-items-center px-3">
                        {/* 왼쪽: 제목 */}
                        <h5 className="fw-bold m-0 text-truncate text-start" style={{ maxWidth: '60%' }}>
                            {post.attributes.title || folder}
                        </h5>

                        {/* 오른쪽 끝: 버튼 그룹 */}
                        <div className="d-flex gap-2 flex-shrink-0">
                            <LanguageRouterLink to={pagination.prev ? `/post/${pagination.prev.folder}` : "#"}
                                className={`btn btn-sm ${!pagination.prev ? 'btn-light disabled' : 'btn-outline-secondary'}`}>
                                <FaChevronLeft />
                            </LanguageRouterLink>

                            <LanguageRouterLink to="/post" className="btn btn-sm btn-outline-dark px-3">
                                <FaList />
                            </LanguageRouterLink>

                            <LanguageRouterLink to={pagination.next ? `/post/${pagination.next.folder}` : "#"}
                                className={`btn btn-sm ${!pagination.next ? 'btn-light disabled' : 'btn-outline-secondary'}`}>
                                <FaChevronRight />
                            </LanguageRouterLink>
                        </div>
                    </div>
                </div>
                <ReadingBar />
            </div>

            {/* 2. 마크다운 본문 섹션 */}
            <article lang="ko" className="container-fluid my-5" style={{ maxWidth: '900px' }}>
                <header className="px-3 mb-4"><h1>{post.attributes.title}</h1><p className="text-secondary">{t("post.byline", { date: folder.slice(0, 10) })}</p></header>
                {folder.startsWith("2026-07-02") && <aside className="alert alert-info">이 글은 초기 추정 또는 개별 실험 기록입니다. 후속 실측과 해석은 <LanguageRouterLink to="/post/2026-07-04-001-Damage3">전투 공식 실측 분석 총정리</LanguageRouterLink>에서 함께 확인하세요.</aside>}
                <div className="markdown-body text-start px-3">
                    <ReactMarkdown
                        remarkPlugins={[remarkGfm, remarkMath]}
                        rehypePlugins={[rehypeRaw, rehypeSlug, rehypeKatex]}
                        components={{
                            h1: ({ children, id }) => <h2 id={id}>{children}</h2>,
                            "thief-zone-map": () => <Suspense fallback={null}><ThiefHeatmapCard /></Suspense>,
                            a: ({ href, children }) => <a href={postAssetUrl(folder, href)}>{children}</a>,
                            code({ node, inline, className, children, ...props }) {
                                void node;
                                const match = /language-(\w+)/.exec(className || "");
                                return !inline && match ? (
                                    <SyntaxHighlighter style={vscDarkPlus} language={match[1]} PreTag="div" {...props}>
                                        {String(children).replace(/\n$/, "")}
                                    </SyntaxHighlighter>
                                ) : (
                                    <code className={className} {...props}>{children}</code>
                                );
                            },
                            img: ({ src, alt }) => {
                                // 1. URL 인코딩된 한글을 다시 원래 한글로 변환 (decodeURI 사용)
                                const decodedSrc = decodeURI(src);

                                const imagePath = postAssetUrl(folder, decodedSrc);

                                return (
                                    <img
                                        src={imagePath}
                                        alt={alt}
                                        style={{ maxWidth: "100%", borderRadius: "8px", margin: "20px 0" }}
                                    />
                                );
                            },
                            table: ({ children }) => (
                                <div className="table-responsive my-4">
                                    <table className="table table-bordered table-striped">{children}</table>
                                </div>
                            )
                        }}
                    >
                        {post.body}
                    </ReactMarkdown>
                </div>
                <ResearchHub contextual folder={folder} />
            </article>
        </div>
    </>);
}
