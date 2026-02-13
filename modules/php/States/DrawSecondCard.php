<?php

namespace Bga\Games\TicketToRideEurope\States;

use Bga\GameFramework\States\GameState;
use Bga\GameFramework\States\PossibleAction;
use Bga\GameFramework\StateType;
use Bga\Games\TicketToRideEurope\Game;

class DrawSecondCard extends GameState {
    public function __construct(protected Game $game)
    {
        parent::__construct($game,
            id: ST_PLAYER_DRAW_SECOND_CARD,
            type: StateType::ACTIVE_PLAYER,
            name: 'drawSecondCard',
            description: clienttranslate('${actplayer} must draw a train car card'),
            descriptionMyTurn: clienttranslate('${you} must draw a train car card'),
        );
    }

    function getArgs() {
        $maxHiddenCardsPick = min(1, $this->game->trainCarManager->getRemainingTrainCarCardsInDeck(true));
        $availableVisibleCards = $this->game->trainCarManager->getVisibleTrainCarCards(true);

        return [
            'maxHiddenCardsPick' => $maxHiddenCardsPick,
            'availableVisibleCards' => $availableVisibleCards,
        ];
    }

    #[PossibleAction]
    public function actDrawSecondDeckCard(int $activePlayerId) {
        $this->game->trainCarManager->drawTrainCarCardsFromDeck($activePlayerId, 1, true);

        $this->bga->tableStats->inc('collectedTrainCarCards', 1);
        $this->bga->playerStats->inc('collectedTrainCarCards', 1, $activePlayerId);
        $this->bga->tableStats->inc('collectedHiddenTrainCarCards', 1);
        $this->bga->playerStats->inc('collectedHiddenTrainCarCards', 1, $activePlayerId);

       return $this->game->getMap()->useTrackBedPieces ? PlaceTrackPiece::class : NextPlayer::class;
    }
    
    #[PossibleAction]
    public function actDrawSecondTableCard(int $id, int $activePlayerId) {
        $card = $this->game->trainCarManager->drawTrainCarCardsFromTable($activePlayerId, $id, true);

        $this->bga->tableStats->inc('collectedTrainCarCards', 1);
        $this->bga->playerStats->inc('collectedTrainCarCards', 1, $activePlayerId);
        $this->bga->tableStats->inc('collectedVisibleTrainCarCards', 1);
        $this->bga->playerStats->inc('collectedVisibleTrainCarCards', 1, $activePlayerId);
        if ($card->type == 0) {
            $this->bga->tableStats->inc('collectedVisibleLocomotives', 1);
            $this->bga->playerStats->inc('collectedVisibleLocomotives', 1, $activePlayerId);
        }

        return $this->game->getMap()->useTrackBedPieces ? PlaceTrackPiece::class : NextPlayer::class;
    }

    function zombie(int $playerId) {
        if ($this->game->trainCarManager->getRemainingTrainCarCardsInDeck(true) > 0) {
            return $this->actDrawSecondDeckCard($playerId);
        }
        $cards = $this->game->trainCarManager->getVisibleTrainCarCards(true);
        if (count($cards) > 0) {
            return $this->actDrawSecondTableCard(reset($cards)->id, $playerId);
        }
        return $this->game->getMap()->useTrackBedPieces ? PlaceTrackPiece::class : NextPlayer::class;
    }
}
