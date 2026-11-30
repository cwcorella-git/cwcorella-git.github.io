// One module, two tabs. /photos and /memes are the same page over different containers, so a change to one is
// a change to both. Everything that differs between them is in this table; nothing else may say "photos".
//
//   api      the library-api route prefix (its own folder and database on the server)
//   dir      where the sealed capsule's index is served from
//   repoDir  the same place, as a path in this repo (what promote commits to)
//   hiddenByDefault  tags whose items stay off the timeline until the tag is included (empty until the operator names some)
export interface Collection {
	id: 'photos' | 'memes';
	/** nav and page wording */
	label: string;
	one: string;
	many: string;
	api: string;
	dir: string;
	repoDir: string;
	hiddenByDefault: string[];
}

export const PHOTOS: Collection = {
	id: 'photos', label: 'photos', one: 'photo', many: 'photos',
	api: '/photos', dir: '/docs/private/photos', repoDir: 'static/docs/private/photos', hiddenByDefault: []
};
export const MEMES: Collection = {
	id: 'memes', label: 'memes', one: 'meme', many: 'memes',
	api: '/memes', dir: '/docs/private/memes', repoDir: 'static/docs/private/memes', hiddenByDefault: []
};
export const COLLECTIONS = [PHOTOS, MEMES] as const;
