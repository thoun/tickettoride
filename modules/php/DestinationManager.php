<?php
declare(strict_types=1);

namespace Bga\Games\TicketToRideEurope;

use Bga\GameFramework\Components\Deck;
use Bga\GameFramework\SystemException;
use Bga\GameFramework\UserException;
use Bga\Games\TicketToRideEurope\Objects\Destination;

class DestinationManager {

    public Deck $destinations;

    protected \Bga\GameFramework\Bga $bga;

    function __construct(
        protected Game $game,
    ) {
        $this->bga = $game->bga;
        $this->destinations = $this->game->deckFactory->createDeck('destination');
    }

    /**
     * Transforms a Destination Db object to Destination class.
     */    
    /*private but used for DebugUtilTrait*/ function getDestinationFromDb(?array $dbObject): Destination {
        if (!$dbObject || !array_key_exists('id', $dbObject)) {
            throw new SystemException("Destination doesn't exists ".json_encode($dbObject));
        }
        return new Destination($dbObject, $this->game->getMap()->destinations);
    }

    /**
     * Transforms a Destination Db object array to Destination class array.
     * 
     * @return Destination[]
     */    
    private function getDestinationsFromDb(array $dbObjects): array {
        return array_map(fn($dbObject) => $this->getDestinationFromDb($dbObject), array_values($dbObjects));
    }

    /**
     * Create destination cards.
     */
    public function createDestinations(): void {
        $expansionOption = $this->game->getExpansionOption();
        $destinations = $this->game->getMap()->getDestinationToGenerate($expansionOption);
        //debug($this->getMap()->code, $expansionOption, $destinations);

        foreach($destinations as $deck => $cards) {
            $this->destinations->createCards($cards, $deck);
            $this->destinations->shuffle($deck);
        }
    }
	
    /**
     * Pick destination cards for beginning choice.
     * 
     * @return Destination[]
     */
    public function pickInitialDestinationCards(int $playerId): array {
        $expansionOption = $this->game->getExpansionOption();
        $pick = $this->game->getMap()->getInitialDestinationPick($expansionOption);

        $cards = [];
        foreach ($pick as $deck => $number) {
            $cards = array_merge($cards, $this->pickDestinationCards($playerId, $number, $deck));
        }

		return $cards;
    }	

    /**
     * Select kept destination cards for beginning choice. 
     * Unused destination cards are set back on the deck or discarded.
     */
    public function keepInitialDestinationCards(int $playerId, array $ids): void {
		$this->keepDestinationCards(
            $playerId, 
            $ids, 
            $this->game->getMap()->getInitialDestinationMinimumKept($this->game->getExpansionOption()), 
            $this->game->getMap()->unusedInitialDestinationsGoToDeckBottom, 
            true, 
        );
    }	
	
    /**
     * Pick destination cards for pick destination action.
     * 
     * @return Destination[]
     */
    public function pickAdditionalDestinationCards(int $playerId): array {
        $cards = $this->pickDestinationCards($playerId, $this->game->getMap()->getAdditionalDestinationCardNumber($this->game->getExpansionOption()));
        if ($cards) {
            $this->game->stopAutoPickForSetting('stopOnNewDestinations');
        }
        return $cards;
    }	

    /**
     * Select kept destination cards for pick destination action. 
     * Unused destination cards are set back on the deck or discarded.
     */
    public function keepAdditionalDestinationCards(int $playerId, array $ids): void {
		$this->keepDestinationCards(
            $playerId, 
            $ids, 
            $this->game->getMap()->additionalDestinationMinimumKept, 
            $this->game->getMap()->unusedAdditionalDestinationsGoToDeckBottom,
            false,
        );
    }

    /**
     * Get destination picked cards (cards player can choose).
     * 
     * @return Destination[]
     */
    public function getPickedDestinationCards(int $playerId): array {
        $cards = $this->getDestinationsFromDb($this->destinations->getCardsInLocation("pick$playerId"));
        return $cards;
    }

    /**
     * Keep only the physical card identity; destination details are already in the map data.
     *
     * @param Destination[] $destinations
     * @return array<array{id: int, type: int, type_arg: int}>
     */
    public function getDestinationReferences(array $destinations): array {
        return array_map(fn($destination) => [
            'id' => $destination->id,
            'type' => $destination->type,
            'type_arg' => $destination->type_arg,
        ], $destinations);
    }

    /**
     * get remaining destination cards in deck.
     */
    public function getRemainingDestinationCardsInDeck(): int {
        $remaining = intval($this->destinations->countCardInLocation('deck'));

        if ($remaining == 0) {
            $remaining = intval($this->destinations->countCardInLocation('discard'));
        }

        return $remaining;
    }

    /**
     * place a number of destinations cards to pick$playerId.
     * 
     * @return Destination[]
     */
    private function pickDestinationCards(int $playerId, int $number, string $from = 'deck'): array {
        $cards = $this->getDestinationsFromDb($this->destinations->pickCardsForLocation($number, $from, "pick$playerId"));
        return $cards;
    }

    /**
     * move selected cards to player hand, and empty pick$playerId.
     */
    private function keepDestinationCards(int $playerId, array $ids, int $minimum, bool $toDeckBottom, bool $secret): void {
        if (count($ids) < $minimum) {
            throw new UserException("You must keep at least $minimum cards.");
        }

        if ($ids !== []) {
            $placeholders = implode(', ', array_fill(0, count($ids), '?'));
            $unavailable = $this->bga->db->getValue(
                "SELECT COUNT(*) FROM destination WHERE `card_location` != ? AND `card_id` IN ($placeholders)",
                ["pick$playerId", ...array_values($ids)],
            );
            if ((int) $unavailable > 0) {
                throw new UserException("Selected cards are not available.");
            }
        }

        $destinationCards = $this->getDestinationsFromDb($this->destinations->getCards($ids));
        $countByType = [];
        foreach ($destinationCards as $destinationCard) {
            if (!isset($countByType[$destinationCard->type])) {
                $countByType[$destinationCard->type] = 0;
            }
            $countByType[$destinationCard->type]++;
        }
        if (($countByType[2] ?? 0) > 1) { // for Europe
            throw new UserException(clienttranslate('You cannot keep more than one long route'));
        }

        $this->destinations->moveCards($ids, 'hand', $playerId);

        $remainingCardsInPick = intval($this->destinations->countCardInLocation("pick$playerId"));
        if ($remainingCardsInPick > 0) {
            if ($toDeckBottom) {
                $this->destinations->shuffle("pick$playerId");
                // we put remaining cards in pick at the bottom of the deck
                $this->bga->db->execute(
                    "UPDATE destination SET `card_location_arg` = card_location_arg + :card_count WHERE `card_location` = 'deck'",
                    ['card_count' => $remainingCardsInPick],
                );
                $this->destinations->moveAllCardsInLocationKeepOrder("pick$playerId", 'deck');
            } else {
                // we discard remaining cards in pick
                $this->destinations->moveAllCardsInLocation("pick$playerId", 'void');
            }
        }

        $args = [
            'playerId' => $playerId,
            'player_name' => $this->game->getPlayerNameById($playerId),
            'count' => count($ids),
            'number' => $this->getPlayerHandCount($playerId),
            'remainingDestinationsInDeck' => $this->getRemainingDestinationCardsInDeck(),
        ];

        if ($secret) {
            $destinations = $this->getDestinationsFromDb($this->destinations->getCards($ids));
            $args['destinations'] = $this->getDestinationReferences($destinations);
            $this->game->notify->player($playerId, 'destinationsPicked', '', $args);
        } else {
            $destinations = $this->getDestinationsFromDb($this->destinations->getCards($ids));
            $args['_private'] =  [
                $playerId => [
                    'destinations' => $this->getDestinationReferences($destinations),
                ],
            ];
            $args['_merge_private'] = true;
            $this->game->notify->all('destinationsPicked', clienttranslate('${player_name} keeps ${count} destinations'), $args);
        }
    }

    public function discardDestination(Destination $destination) {
        $this->destinations->moveCard($destination->id, 'discard');
    }
    
    public function getPlayerHandCount(int $playerId): int {
        return intval($this->destinations->countCardInLocation('hand', $playerId));
    }
    
    /**
     * @return Destination[]
     */
    public function getPlayerHand(int $playerId): array {
        return $this->getDestinationsFromDb($this->destinations->getCardsInLocation('hand', $playerId));
    }
    
    /**
     * @return Destination[]
     */
    public function getCompletedDestinations(int $playerId): array {
        return $this->getDestinationsFromDb($this->destinations->getCards($this->getCompletedDestinationsIds($playerId)));
    }
    
    /**
     * @return Destination[]
     */
    public function getUncompletedDestinations(int $playerId): array {
        return $this->getDestinationsFromDb($this->destinations->getCards($this->getUncompletedDestinationsIds($playerId)));
    }

    /**
     * @return int[]
     */
    public function getCompletedDestinationsIds(int $playerId): array {
        $sql = "SELECT `card_id` FROM `destination` WHERE `card_location` = 'hand' AND `card_location_arg` = :player_id AND `completed` = 1";
        return array_map('intval', $this->bga->db->getSingleValueList($sql, ['player_id' => $playerId]));
    }

    /**
     * @return int[]
     */
    private function getUncompletedDestinationsIds(int $playerId): array {
        $sql = "SELECT `card_id` FROM `destination` WHERE `card_location` = 'hand' AND `card_location_arg` = :player_id AND `completed` = 0";
        return array_map('intval', $this->bga->db->getSingleValueList($sql, ['player_id' => $playerId]));
    }

    function checkCompletedDestinations(int $playerId) {
        $handDestinations = $this->getPlayerHand($playerId);
        $alreadyCompleted = $this->getCompletedDestinationsIds($playerId);

        foreach($handDestinations as $destination) {
            if (!in_array($destination->id, $alreadyCompleted)) {
                $destinationRoutes = $this->game->mapManager->getDestinationRoutes($playerId, $destination);
                if ($destinationRoutes != null) {
                    $this->markCompletedDestination($playerId, $destination, $destinationRoutes);
                }
            }
        }
    }

    function markCompletedDestination(int $playerId, object $destination, array $destinationRoutes, array $stations = []) {
        $this->bga->db->execute('UPDATE `destination` SET `completed` = 1 WHERE `card_id` = :card_id', ['card_id' => $destination->id]);

        $message = count($stations) > 0 ?
            clienttranslate('${you} completed a new destination : ${from} - ${to} using station(s) : ${city_name}') :
            clienttranslate('${you} completed a new destination : ${from} - ${to}');
        $this->bga->notify->player($playerId, 'destinationCompleted', $message, [
            'playerId' => $playerId,
            'destinationId' => $destination->id,
            'destinationType' => $destination->type,
            'destinationTypeArg' => $destination->type_arg,
            'from' => $this->game->getCityName($destination->from),
            'to' => $this->game->getLogTo($destination),
            'you' => clienttranslate('You'),
            'i18n' => ['you'],
            'destinationRouteIds' => array_values(array_map(fn($route) => $route->id, $destinationRoutes)),
            'stationCityIds' => $stations,
            'city_name' => implode(', ', array_map(fn($station) => $this->game->getCityName($station), $stations)),
        ]);

        $this->bga->playerStats->inc('completedDestinations', 1, $playerId, updateTableStat: true);
    }
}
