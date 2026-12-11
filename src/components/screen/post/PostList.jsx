import ResearchHub from './ResearchHub';
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import LanguageRouterLink from "@src/components/template/LanguageRouterLink";
import SafeImage from "@src/components/template/SafeImage";
import SEO from "../../template/SEO";
import { postIndex } from './postIndex';
import { postAssetUrl } from './postAssets';



export default function PostList() {
    const { t } = useTranslation();

    const posts = useMemo(() => {
        return [...postIndex].reverse()
            .map(({ folder: folderName, attributes, image }, index) => {
                // image: the body's first markdown image, extracted at build time (vite.config.js postFrontMatter).
                const thumbnailUrl = image ? postAssetUrl(folderName, image) : null;

                return {
                    no: index,
                    title: attributes.title || t("post.untitled"),
                    folder: folderName,
                    date: attributes.date || "",
                    tags: attributes.tags || [],
                    summary: attributes.description || "",
                    thumbnail: thumbnailUrl,
                }
            });
    }, [t]);

    return (<>
        <SEO title={t("seo:post.list.title")}/>

        <div className="container-fluid mb-5">
            <h1>{t("post.listTitle")}</h1>
            <p>{t("post.listDescription")}</p>
            <ResearchHub />
            <h2 className="h4">{t("post.allPosts", { count: posts.length })}</h2>

            <hr />

            <ul className="list-group list-group-flush">
                {posts.map(post => (
                    <li className="list-group-item p-4 border-0 px-0" key={post.no}>
                        <div className="shadow p-4 rounded border border-secondary">
                            <div className="row g-0">
                                {/* ✅ 썸네일 영역: 이미지가 있을 때만 표시 */}
                                {post.thumbnail && (
                                    <div className="col-sm-2">
                                        <LanguageRouterLink to={`/post/${post.folder}`}>
                                            <SafeImage
                                                src={post.thumbnail}
                                                alt={post.title}
                                                className="img-fluid img-thumbnail h-100 w-100"
                                                style={{ objectFit: 'cover', minHeight: '200px' }}
                                            />
                                        </LanguageRouterLink>
                                    </div>
                                )}
                                <div className={post.thumbnail ? "col-sm-10" : "col-12"}>
                                    <div className="p-4 h-100 d-flex flex-column">
                                        <h3 className="mb-3 fw-bold">
                                            <LanguageRouterLink to={`/post/${post.folder}`} className="text-primary text-decoration-none">
                                                {post.title}
                                            </LanguageRouterLink>
                                        </h3>
                                        <p className="text-muted flex-grow-1" style={{
                                            display: '-webkit-box',
                                            WebkitLineClamp: '3',
                                            WebkitBoxOrient: 'vertical',
                                            overflow: 'hidden'
                                        }}>
                                            {post.summary}
                                        </p>
                                    </div>
                                </div>
                            </div>

                        </div>
                    </li>
                ))}
            </ul>
        </div>
    </>)
}
