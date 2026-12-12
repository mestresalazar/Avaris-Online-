import Menu from './menu';

import { Packets } from '@kaetram/common/network';

import type Game from '../game';
import type { PartyAction, PartyData } from '@kaetram/common/network/impl/party';

export default class Party extends Menu {
    private input: HTMLInputElement = document.querySelector('#party-username')!;
    private message: HTMLElement = document.querySelector('#party-message')!;
    private invite: HTMLElement = document.querySelector('#party-invite')!;
    private inviteActions: HTMLElement = document.querySelector('#party-invite-actions')!;
    private summary: HTMLElement = document.querySelector('#party-summary')!;
    private members: HTMLElement = document.querySelector('#party-members')!;
    private management: HTMLElement = document.querySelector('#party-management')!;
    private createButton: HTMLElement = document.querySelector('#party-create')!;
    private leaveButton: HTMLElement = document.querySelector('#party-leave')!;

    public constructor(private game: Game) {
        super('#party', '#close-party', '#party-button');

        this.input.addEventListener('keydown', (event) => event.stopPropagation());
        this.button.addEventListener('keydown', (event) => {
            if (event.key !== 'Enter' && event.key !== ' ') return;
            event.preventDefault();
            this.toggle();
        });
        this.createButton.addEventListener('click', () => this.send('create'));
        this.leaveButton.addEventListener('click', () => this.send('leave'));
        document
            .querySelector('#party-accept')!
            .addEventListener('click', () => this.send('accept'));
        document
            .querySelector('#party-decline')!
            .addEventListener('click', () => this.send('decline'));
        document
            .querySelector('#party-invite-button')!
            .addEventListener('click', () => this.send('invite'));
        document.querySelector('#party-kick')!.addEventListener('click', () => this.send('kick'));
    }

    public handle(data: PartyData): void {
        this.message.textContent = data.message || '';
        this.invite.textContent = data.invite ? `Convite de ${data.invite}` : '';
        this.inviteActions.hidden = !data.invite;
        this.summary.textContent = data.leader
            ? `Líder: ${data.leader} · ${data.members.length}/4 vagas`
            : 'Fora da Party · 0/4 vagas';
        this.members.replaceChildren();
        for (let username of data.members) {
            let member = document.createElement('li');
            member.className = 'party-member occupied';
            member.textContent = username === data.leader ? `${username} · Líder` : username;
            this.members.append(member);
        }
        for (let slot = data.members.length; slot < 4; slot++) {
            let member = document.createElement('li');
            member.className = 'party-member empty';
            member.textContent = 'Vaga disponível';
            this.members.append(member);
        }
        this.createButton.hidden = !!data.leader;
        this.leaveButton.hidden = !data.leader;
        this.management.hidden = !data.isLeader;
        if (data.invite && !this.isVisible()) this.show();
    }

    private send(action: PartyAction): void {
        this.game.socket.send(Packets.Party, { action, username: this.input.value.trim() });
    }
}
