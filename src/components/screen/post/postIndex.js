// Front matter only (see postFrontMatter in vite.config.js); full markdown stays in the post page's chunk.
const modules = import.meta.glob([
    '/src/assets/md/*/readme.md',
    '!/src/assets/md/9999-99-99*/readme.md',
], { eager: true, query: '?frontmatter', import: 'default' });

export const postIndex = Object.keys(modules).sort().map(path => ({ folder: path.split('/').at(-2), attributes: modules[path].attributes, image: modules[path].image }));
