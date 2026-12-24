import React from 'react'
import './awards.css'
import { IconCertificate, IconTrophy } from '@tabler/icons-react';

// Same colors as the winner badges on the cards
const PLACES = [{ label: '1st', color: '#D99A00' }, { label: '2nd', color: '#8C8C8C' }, { label: '3rd', color: '#8a5521' }];

// Awards from the API, newest first. One that belongs to an entry on the site opens that entry.
// The heading is left out when the picked category already says Awards.
function Awards({ awards, entries, onOpen, heading }) {
    return (
        <section className='awards' aria-label='Awards'>
            {heading && <h2 className='awards_title'>Awards</h2>}
            <ul className='awards_list'>
                {awards.map((award) => {
                    const entry = award.entry === null ? null : entries.find((item) => item.id === award.entry);
                    const Icon = award.kind === 'hackathon' || award.place ? IconTrophy : IconCertificate;
                    return (
                        <li key={`${award.title}-${award.year}`} className='awards_item'>
                            <span className='awards_year'>{award.year}</span>
                            <span className='awards_icon'>
                                <Icon size={30} stroke={1.4} aria-hidden='true' color={award.place ? PLACES[award.place - 1].color : undefined} />
                                {award.place && <span className='awards_place'>{PLACES[award.place - 1].label}</span>}
                            </span>
                            <span className='awards_text'>
                                <span className='awards_name'>{award.title}</span>
                                {award.issuer && <span className='awards_issuer'>{award.issuer}</span>}
                                {award.description && <span className='awards_issuer'>{award.description}</span>}
                                {award.file && <a className='awards_link' href={award.file} target='_blank' rel='noreferrer'>{award.file.endsWith('.pdf') ? 'Certificate' : 'Photo'}</a>}
                            </span>
                            {entry && <button type='button' className='awards_link awards_entry' onClick={() => onOpen(entry)}>{entry.title}</button>}
                        </li>
                    );
                })}
            </ul>
        </section>
    );
}

export default Awards;
