export type PostComment = {
	id: string;
	text: string;
	postedAt: string;
	updatedAt: string;
	edited: boolean;
	score: number;
	author: {
		id: string;
		name: string;
		slug: string;
		profilePicture: string;
	};
};
