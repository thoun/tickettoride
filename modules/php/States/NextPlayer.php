<?php

namespace Bga\Games\TicketToRideEurope\States;

use Bga\GameFramework\States\GameState;
use Bga\GameFramework\StateType;
use Bga\Games\TicketToRideEurope\Game;

class NextPlayer extends GameState {
    public function __construct(protected Game $game)
    {
        parent::__construct($game,
            id: ST_NEXT_PLAYER,
            type: StateType::GAME,
            updateGameProgression: true,
        );
    }

    function onEnteringState(int $activePlayerId) {
        $this->bga->tableStats->inc('turnsNumber', 1);
        $this->bga->playerStats->inc('turnsNumber', 1, $activePlayerId);

        $this->game->legendaryCharacterManager->onEndTurn();
        if ($this->game->getMap()->useTechnologyCards) {
            if ($this->bga->globals->get('THERMOCOMPRESSOR_REMAINING', 0) > 0) {
                $this->game->returnThermocompressor($activePlayerId);
            }
            $this->bga->globals->set('TECHNOLOGY_CARD_BOUGHT_THIS_TURN', false);
        }

        $lastTurn = intval($this->game->getGameStateValue(LAST_TURN));

        // check if it was last action from player who started last turn
        if ($lastTurn == $activePlayerId) {
           return EndScore::class;
        }
        if ($lastTurn == 0) {
            // check if last turn is started    
            if ($this->game->getMap()->isLastTurn($this->game)) {
                $this->game->setGameStateValue(LAST_TURN, $activePlayerId);

                $this->notify->all('lastTurn', clienttranslate('${player_name} has ${number} train cars or less, starting final turn !'), [
                    'playerId' => $activePlayerId,
                    'player_name' => $this->game->getPlayerNameById($activePlayerId),
                    'number' => 2,
                ]);
            }
        }

        $playerId = $this->game->activeNextPlayer();
        $this->game->giveExtraTime($playerId);
        return ChooseAction::class;
    }
}
