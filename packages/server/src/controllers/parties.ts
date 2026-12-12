import PartyPacket from '@kaetram/common/network/impl/party';
import log from '@kaetram/common/util/log';

import type World from '../game/world';
import type Player from '../game/entity/character/player/player';
import type { PartyData, PartyRequest } from '@kaetram/common/network/impl/party';

interface Party {
    leader: Player;
    members: Player[];
}

export default class Parties {
    private parties = new Map<Player, Party>();
    private invites = new Map<Player, Party>();

    public constructor(private world: World) {}

    public handle(player: Player, request: PartyRequest): void {
        if (!player.ready || !request || typeof request !== 'object')
            return log.warning(`Invalid party request from ${player.username}.`);

        switch (request.action) {
            case 'create': {
                if (this.parties.has(player))
                    return this.send(player, 'Você já está em uma party.');
                let party = { leader: player, members: [player] };
                this.parties.set(player, party);
                this.invites.delete(player);
                return this.sync(party);
            }
            case 'invite': {
                let party = this.parties.get(player);
                if (!party || party.leader !== player)
                    return this.send(player, 'Somente o líder pode convidar.');
                if (party.members.length >= 4) return this.send(player, 'A party está cheia.');
                if (typeof request.username !== 'string')
                    return this.send(player, 'Informe o nome do jogador.');
                let target = this.world.entities.getPlayer(request.username.trim());
                if (!target || !target.ready || target.connection.closed)
                    return this.send(player, 'Jogador não encontrado.');
                if (this.parties.has(target))
                    return this.send(player, 'Jogador já está em uma party.');
                if (this.invites.has(target))
                    return this.send(player, 'Jogador já possui um convite.');
                this.invites.set(target, party);
                this.send(target, `${player.username} convidou você para uma party.`);
                return this.send(player, `Convite enviado para ${target.username}.`);
            }
            case 'accept': {
                let party = this.invites.get(player);
                this.invites.delete(player);
                if (!party || this.parties.get(party.leader) !== party)
                    return this.send(player, 'Convite não está mais disponível.');
                if (this.parties.has(player))
                    return this.send(player, 'Você já está em uma party.');
                if (party.members.length >= 4) return this.send(player, 'A party está cheia.');
                party.members.push(player);
                this.parties.set(player, party);
                return this.sync(party);
            }
            case 'decline': {
                this.invites.delete(player);
                return this.send(player, 'Convite recusado.');
            }
            case 'leave': {
                if (!this.parties.has(player))
                    return this.send(player, 'Você não está em uma party.');
                return this.remove(player);
            }
            case 'kick': {
                let party = this.parties.get(player);
                if (!party || party.leader !== player)
                    return this.send(player, 'Somente o líder pode expulsar.');
                if (typeof request.username !== 'string')
                    return this.send(player, 'Informe o nome do jogador.');
                let target = party.members.find(
                    (member) => member.username.toLowerCase() === request.username!.toLowerCase()
                );
                if (!target || target === player) return this.send(player, 'Membro inválido.');
                this.remove(target);
                return;
            }
            default: {
                return this.send(player, 'Ação de party inválida.');
            }
        }
    }

    public disconnect(player: Player): void {
        this.invites.delete(player);
        this.remove(player);
    }

    public nearby(player: Player): Player[] {
        let party = this.parties.get(player);
        if (!party) return [player];
        return party.members.filter(
            (member) =>
                member.ready &&
                !member.connection.closed &&
                member.minigame === player.minigame &&
                player.getDistance(member) <= 15
        );
    }

    private remove(player: Player): void {
        let party = this.parties.get(player);
        if (!party) return;
        this.parties.delete(player);
        party.members = party.members.filter((member) => member !== player);
        if (party.leader === player && party.members.length > 0) [party.leader] = party.members;
        if (party.members.length === 0)
            for (let [target, invitedParty] of this.invites)
                if (invitedParty === party) {
                    this.invites.delete(target);
                    this.send(target, 'A party não está mais disponível.');
                }
        if (!player.connection.closed) this.send(player, 'Você saiu da party.');
        this.sync(party);
    }

    private sync(party: Party): void {
        for (let member of party.members) this.send(member);
    }

    private send(player: Player, message?: string): void {
        let party = this.parties.get(player),
            invite = this.invites.get(player),
            data: PartyData = {
                leader: party?.leader.username,
                isLeader: party?.leader === player,
                members: party?.members.map((member) => member.username) || [],
                invite: invite?.leader.username,
                message
            };
        player.send(new PartyPacket(data));
    }
}
