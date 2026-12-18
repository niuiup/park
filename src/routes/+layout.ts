const githubPagesBuild = import.meta.env.MODE === 'github-pages';

export const ssr = !githubPagesBuild;
