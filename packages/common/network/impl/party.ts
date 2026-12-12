import Packet from '../packet';

import { Packets } from '@kaetram/common/network';

export type PartyAction = 'create' | 'invite' | 'accept' | 'decline' | 'leave' | 'kick';

export interface PartyRequest {
    action: PartyAction;
    username?: string;
}

export interface PartyData {
    leader?: string;
    isLeader: boolean;
    members: string[];
    invite?: string;
    message?: string;
}

export default class PartyPacket extends Packet {
    public constructor(data: PartyData) {
        super(Packets.Party, undefined, data);
    }
}
