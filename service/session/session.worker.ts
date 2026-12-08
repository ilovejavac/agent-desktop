import { create, deleteSession, list } from './session.sqlite.ts';

export default {
    create,
    delete: deleteSession,
    list,
};
