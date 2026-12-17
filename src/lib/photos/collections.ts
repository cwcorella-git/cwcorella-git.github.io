// One module, two tabs. /photos and /memes are the same page over different containers, so a change to one is
// a change to both. Everything that differs between them is in this table; nothing else may say "photos".
//
//   api      the library-api route prefix (its own folder and database on the server)
//   dir      where the sealed capsule's index is served from
//   repoDir  the same place, as a path in this repo (what promote commits to)
//   hiddenByDefault  tags whose items stay off the timeline until switched on (or the tag is included)
export interface Collection {
	id: 'photos' | 'memes' | 'avatars' | 'music';
	/** what the container holds: pictures (thumbs, lightbox, promote) or sound (rows, player bar) */
	kind: 'image' | 'audio';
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
	id: 'photos', kind: 'image', label: 'photos', one: 'photo', many: 'photos',
	api: '/photos', dir: '/docs/private/photos', repoDir: 'static/docs/private/photos', hiddenByDefault: ['hidden', 'personal', 'selfie', 'nsfw', 'motion']
};
export const MEMES: Collection = {
	id: 'memes', kind: 'image', label: 'memes', one: 'meme', many: 'memes',
	api: '/memes', dir: '/docs/private/memes', repoDir: 'static/docs/private/memes', hiddenByDefault: ['hidden', 'personal']
};
export const AVATARS: Collection = {
	id: 'avatars', kind: 'image', label: 'avatars', one: 'avatar', many: 'avatars',
	api: '/avatars', dir: '/docs/private/avatars', repoDir: 'static/docs/private/avatars', hiddenByDefault: ['hidden']
};
export const MUSIC: Collection = {
	id: 'music', kind: 'audio', label: 'music', one: 'track', many: 'tracks',
	api: '/music', dir: '/docs/private/music', repoDir: 'static/docs/private/music', hiddenByDefault: []
};
export const COLLECTIONS = [PHOTOS, MEMES, AVATARS, MUSIC] as const;
